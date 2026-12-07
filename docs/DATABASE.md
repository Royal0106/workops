# Database design (PostgreSQL + Prisma 7)

## ER diagram

```mermaid
erDiagram
    companies ||--o{ users : "employs (companyId, NULL for corporate admins)"
    companies ||--o{ customers : owns
    companies ||--o{ properties : owns
    companies ||--o{ work_orders : owns
    customers ||--o{ properties : "(companyId, customerId) -> (companyId, id)"
    properties ||--o{ work_orders : "(companyId, propertyId) -> (companyId, id)"
    users ||--o{ work_orders : "assigned: (companyId, assignedTechnicianId) -> (companyId, id)"
    users ||--o{ work_orders : "createdById -> id"

    companies {
        uuid id PK
        text name UK
        text description
        bool isActive
        timestamptz createdAt
        timestamptz updatedAt
    }
    users {
        uuid id PK
        uuid companyId FK "nullable"
        text fullName
        text email UK "lower-case"
        text passwordHash "bcrypt"
        UserRole role
        bool isActive
    }
    customers {
        uuid id PK
        uuid companyId FK
        text fullName
        text email
        text phone
        text address
    }
    properties {
        uuid id PK
        uuid companyId FK
        uuid customerId FK
        text name
        text address
        text city
        text state
        text postalCode
        text description
    }
    work_orders {
        uuid id PK
        uuid companyId FK
        uuid propertyId FK
        uuid assignedTechnicianId FK "nullable"
        uuid createdById FK
        text title
        text description
        WorkOrderStatus status
        WorkOrderPriority priority
        date scheduledDate
        text technicianNotes
        text completionNotes
        timestamptz completedAt
    }
```

Native PostgreSQL enums: `UserRole` (CORPORATE_ADMIN, COMPANY_ADMIN, TECHNICIAN),
`WorkOrderStatus` (NEW, SCHEDULED, IN_PROGRESS, COMPLETED), `WorkOrderPriority` (LOW, MEDIUM, HIGH, URGENT).

Types: all ids are `UUID`; timestamps are `TIMESTAMPTZ(3)` (stored as UTC instants); `scheduledDate`
is a plain `DATE` (a calendar day with no time zone, so it can't shift by a day between time zones);
long text is `TEXT`.

## Multi-tenancy model

All tenants share one database and one schema. `companyId` is the tenant key on every
tenant-owned table. Isolation is enforced in **two independent layers**:

1. **Database (integrity).** Composite foreign keys make cross-company *relationships* impossible,
   whatever the application code does.
2. **API (visibility).** Centralised authorisation scopes (`backend/src/common/security/access-scope.ts`)
   are added to every query and every UPDATE, so a user can only *see or change* rows in their scope.

The two layers do different jobs. Layer 1 stops a company-A property from pointing at a
company-B customer. Layer 2 stops a company-A admin from reading company B's customers. Neither
layer replaces the other.

## Composite foreign keys (the core of the isolation)

| Constraint | Columns | References | Effect |
|---|---|---|---|
| `properties_company_customer_fkey` | properties(companyId, customerId) | customers(companyId, id) | A property's customer must be in the same company |
| `work_orders_company_property_fkey` | work_orders(companyId, propertyId) | properties(companyId, id) | A work order's property must be in the same company |
| `work_orders_company_technician_fkey` | work_orders(companyId, assignedTechnicianId) | users(companyId, id) | The assigned technician must be in the same company |

For these to work, each referenced table needs a unique key on `(companyId, id)`:
`customers_companyId_id_key`, `properties_companyId_id_key`, `users_companyId_id_key`.

`assignedTechnicianId` is nullable. PostgreSQL's default `MATCH SIMPLE` skips the FK check
when any referencing column is NULL, so an **unassigned** work order is valid.

All foreign keys use `ON DELETE RESTRICT ON UPDATE RESTRICT`. A customer with properties, a
property with work orders, or a company with any data cannot be deleted by accident.

Prisma generates all of these in `prisma/migrations/20261206000000_init/migration.sql`, from
relation definitions such as:

```prisma
customer Customer @relation(fields: [companyId, customerId], references: [companyId, id],
                            onDelete: Restrict, onUpdate: Restrict, map: "properties_company_customer_fkey")
```

## Rules Prisma cannot express (hand-written migrations)

`prisma/migrations/20261206000100_tenant_integrity/migration.sql` and
`20261206000200_schedule_integrity/migration.sql` were written and reviewed by hand:

| Name | Kind | Rule |
|---|---|---|
| `users_company_required_for_role` | CHECK | `role = 'CORPORATE_ADMIN' OR companyId IS NOT NULL` |
| `users_email_lowercase` | CHECK | e-mails are stored lower-case, so the unique index is case-insensitive |
| `work_orders_completed_at_matches_status` | CHECK | `completedAt` is set **iff** `status = 'COMPLETED'` |
| `work_orders_scheduled_date_required` | CHECK | `SCHEDULED` work orders must have a non-null `scheduledDate` |
| `*_not_blank` | CHECK | required names, titles and addresses cannot be whitespace |
| `work_orders_technician_must_be_active_technician` | trigger | the assigned user must have role TECHNICIAN and `isActive = true` (a CHECK cannot look at another table) |
| `customers/properties/work_orders_company_immutable` | trigger | `companyId` of an existing row cannot change |

The triggers raise SQLSTATE `23514` (check_violation) with a constraint name. The API's exception
filter maps that to a friendly `400` without exposing SQL.

Known gap: the technician trigger runs when a work order is assigned. Deactivating a technician
or changing their role later does **not** unassign their existing work orders. That is deliberate,
so history is kept, and admins can reassign.

## Indexes

| Requirement | Index | Note |
|---|---|---|
| User.email | `users_email_key` (unique) | the unique index *is* the lookup index |
| User.companyId | `users_companyId_id_key` | leading column `companyId` serves companyId lookups |
| User.companyId + role | `users_companyId_role_idx` | technician dropdowns |
| Customer.companyId | `customers_companyId_id_key` | leading column; also the composite-FK target |
| Property.companyId | `properties_companyId_id_key` | leading column; also the composite-FK target |
| Property.customerId | `properties_customerId_idx` | |
| WorkOrder.companyId | `work_orders_companyId_status_idx` | leading column serves companyId-only queries |
| WorkOrder.companyId + status | `work_orders_companyId_status_idx` | |
| WorkOrder.companyId + scheduledDate | `work_orders_companyId_scheduledDate_idx` | |
| WorkOrder.assignedTechnicianId + status | `work_orders_assignedTechnicianId_status_idx` | technician's "my work" list |
| *(extra)* WorkOrder.propertyId | `work_orders_propertyId_idx` | keeps RESTRICT checks on property delete fast |

Separate single-column `companyId` indexes were **not** created. A B-tree index whose leading
column is `companyId` already serves those lookups, so they would be duplicates.

## Verifying the constraints yourself

```sql
-- all constraints
SELECT conrelid::regclass AS "table", conname, pg_get_constraintdef(oid)
FROM pg_constraint WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2;
-- indexes
SELECT tablename, indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2;
-- triggers
SELECT tgrelid::regclass, tgname FROM pg_trigger WHERE NOT tgisinternal;
```

The test `test/db-constraints.e2e-spec.ts` runs the same catalogue checks automatically. It also
attempts every forbidden write directly against PostgreSQL, bypassing the API.

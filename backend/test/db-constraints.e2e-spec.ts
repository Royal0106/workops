import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, expectDbRejection, resetDatabase, SEED_IDS } from './helpers';

/**
 * These tests bypass the API entirely and talk to PostgreSQL through Prisma, proving that
 * the DATABASE itself rejects cross-company data even if application code had a bug.
 */
describe('PostgreSQL integrity constraints (no API involved)', () => {
  let prisma: PrismaClient;
  const S = SEED_IDS;

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDatabase(prisma);
  });
  afterAll(async () => prisma?.$disconnect());

  const workOrder = (overrides: Record<string, unknown> = {}) => ({
    companyId: S.companyA,
    propertyId: S.property(1),
    createdById: S.adminA,
    title: 'Constraint test',
    description: 'Constraint test',
    ...overrides,
  });

  it('accepts a valid same-company work order, including an unassigned one', async () => {
    await expect(prisma.workOrder.create({ data: workOrder({ assignedTechnicianId: S.techA1 }) })).resolves.toBeDefined();
    await expect(prisma.workOrder.create({ data: workOrder({ assignedTechnicianId: null }) })).resolves.toBeDefined();
  });

  it('composite FK: property -> customer of another company is rejected', async () => {
    await expectDbRejection(
      prisma.property.create({ data: { companyId: S.companyA, customerId: S.customer(4), name: 'X', address: 'X' } }),
      /properties_company_customer_fkey|Foreign key/i,
    );
  });

  it('composite FK: work order -> property of another company is rejected', async () => {
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ propertyId: S.property(5) }) }), /work_orders_company_property_fkey|Foreign key/i);
  });

  it('composite FK: work order -> technician of another company is rejected (insert and update)', async () => {
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ assignedTechnicianId: S.techB1 }) }), /work_orders_company_technician_fkey|Foreign key/i);
    await expectDbRejection(
      prisma.workOrder.update({ where: { id: S.workOrder(1) }, data: { assignedTechnicianId: S.techB1 } }),
      /work_orders_company_technician_fkey|Foreign key/i,
    );
  });

  it('trigger: assigned user must have the TECHNICIAN role', async () => {
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ assignedTechnicianId: S.adminA }) }), /not an active technician|work_orders_technician_must_be_active_technician/i);
  });

  it('trigger: assigned technician must be active', async () => {
    await prisma.user.update({ where: { id: S.techA2 }, data: { isActive: false } });
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ assignedTechnicianId: S.techA2 }) }), /not an active technician|work_orders_technician_must_be_active_technician/i);
    await prisma.user.update({ where: { id: S.techA2 }, data: { isActive: true } });
  });

  it('CHECK: company admins and technicians require a companyId; corporate admins do not', async () => {
    const base = { fullName: 'X', passwordHash: 'x' };
    await expectDbRejection(prisma.user.create({ data: { ...base, email: 'nocompany.admin@x.example', role: 'COMPANY_ADMIN', companyId: null } }), /users_company_required_for_role|check/i);
    await expectDbRejection(prisma.user.create({ data: { ...base, email: 'nocompany.tech@x.example', role: 'TECHNICIAN', companyId: null } }), /users_company_required_for_role|check/i);
    await expect(prisma.user.create({ data: { ...base, email: 'corp2@x.example', role: 'CORPORATE_ADMIN', companyId: null } })).resolves.toBeDefined();
  });

  it('CHECK: e-mails must be lower-case, and are unique', async () => {
    await expectDbRejection(prisma.user.create({ data: { fullName: 'X', passwordHash: 'x', email: 'Upper@X.example', role: 'CORPORATE_ADMIN' } }), /users_email_lowercase|check/i);
    await expectDbRejection(prisma.user.create({ data: { fullName: 'X', passwordHash: 'x', email: 'corp2@x.example', role: 'CORPORATE_ADMIN' } }), /Unique|P2002|email/i);
  });

  it('CHECK: completedAt must be set exactly when status is COMPLETED', async () => {
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ status: 'COMPLETED', completedAt: null }) }), /work_orders_completed_at_matches_status|check/i);
    await expectDbRejection(prisma.workOrder.create({ data: workOrder({ status: 'NEW', completedAt: new Date() }) }), /work_orders_completed_at_matches_status|check/i);
  });

  it('CHECK: scheduled work orders require a scheduled date', async () => {
    await expectDbRejection(
      prisma.workOrder.create({ data: workOrder({ status: 'SCHEDULED', scheduledDate: null }) }),
      /work_orders_scheduled_date_required|check/i,
    );
  });

  it('trigger: company ownership of existing rows cannot be changed', async () => {
    // A customer without properties (so no FK would block it) still cannot move company.
    const lonely = await prisma.customer.create({ data: { companyId: S.companyA, fullName: 'Lonely' } });
    await expectDbRejection(prisma.customer.update({ where: { id: lonely.id }, data: { companyId: S.companyB } }), /company_ownership_immutable|cannot be changed/i);
  });

  it('restrictive deletes: a customer with properties / a property with work orders cannot be deleted', async () => {
    await expectDbRejection(prisma.customer.delete({ where: { id: S.customer(1) } }), /Foreign key|fkey|P2003|violates RESTRICT/i);
    await expectDbRejection(prisma.property.delete({ where: { id: S.property(1) } }), /Foreign key|fkey|P2003|violates RESTRICT/i);
    await expectDbRejection(prisma.company.delete({ where: { id: S.companyA } }), /Foreign key|fkey|P2003|violates RESTRICT/i);
  });

  it('the expected constraints, indexes and triggers exist in the migrated schema', async () => {
    const constraints = await prisma.$queryRaw<{ conname: string }[]>`
      SELECT conname FROM pg_constraint WHERE connamespace = 'public'::regnamespace`;
    const names = constraints.map((c) => c.conname);
    expect(names).toEqual(expect.arrayContaining([
      'properties_company_customer_fkey', 'work_orders_company_property_fkey', 'work_orders_company_technician_fkey',
      'users_company_required_for_role', 'work_orders_completed_at_matches_status', 'work_orders_scheduled_date_required', 'users_email_lowercase',
    ]));
    const indexes = (await prisma.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`).map((i) => i.indexname);
    expect(indexes).toEqual(expect.arrayContaining([
      'users_email_key', 'users_companyId_id_key', 'users_companyId_role_idx', 'customers_companyId_id_key',
      'properties_companyId_id_key', 'properties_customerId_idx', 'work_orders_companyId_status_idx',
      'work_orders_companyId_scheduledDate_idx', 'work_orders_assignedTechnicianId_status_idx',
    ]));
    const triggers = (await prisma.$queryRaw<{ tgname: string }[]>`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal`).map((t) => t.tgname);
    expect(triggers).toEqual(expect.arrayContaining(['work_orders_technician_must_be_active_technician', 'customers_company_immutable']));
  });

  it('the seed is idempotent', async () => {
    const before = await prisma.workOrder.count();
    const { seedDemoData } = await import('../src/prisma/seed-data');
    await seedDemoData(prisma, 'another-password-123');
    expect(await prisma.workOrder.count()).toBe(before);
    expect(await prisma.company.count()).toBe(2);
  });
});

import * as bcrypt from 'bcrypt';
import { PrismaClient } from '../generated/prisma/client';
import { UserRole, WorkOrderPriority, WorkOrderStatus } from '../generated/prisma/enums';

/**
 * Fictional demonstration data. Deterministic UUIDs + `upsert(..., update: {})` make the seed
 * IDEMPOTENT: running it again never duplicates rows and never overwrites changes made in the app.
 * All e-mail domains use the reserved `.example` TLD.
 */
const id = (prefix: string, n: number) => `${prefix}-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const SEED_IDS = {
  companyA: id('0000000a', 1),
  companyB: id('0000000b', 1),
  corporate: id('00000001', 1),
  adminA: id('00000002', 1),
  adminB: id('00000002', 2),
  techA1: id('00000003', 1),
  techA2: id('00000003', 2),
  techB1: id('00000003', 3),
  techB2: id('00000003', 4),
  customer: (n: number) => id('00000004', n),
  property: (n: number) => id('00000005', n),
  workOrder: (n: number) => id('00000006', n),
};

export const SEED_EMAILS = {
  corporate: 'corporate@workops.example',
  adminA: 'admin@northwind.example',
  adminB: 'admin@summit.example',
  techA1: 'alex.tech@northwind.example',
  techA2: 'bea.tech@northwind.example',
  techB1: 'carlos.tech@summit.example',
  techB2: 'dana.tech@summit.example',
};

const dayOffset = (days: number) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
};

export async function seedDemoData(prisma: PrismaClient, demoPassword: string): Promise<void> {
  const passwordHash = await bcrypt.hash(demoPassword, 12);
  const S = SEED_IDS;

  await prisma.$transaction(async (tx) => {
    // ---- Companies -------------------------------------------------------------------
    const companies = [
      { id: S.companyA, name: 'Northwind Facility Services', description: 'Commercial and residential maintenance (fictional)' },
      { id: S.companyB, name: 'Summit Property Care', description: 'HVAC, plumbing and electrical services (fictional)' },
    ];
    for (const c of companies) await tx.company.upsert({ where: { id: c.id }, update: {}, create: c });

    // ---- Users -----------------------------------------------------------------------
    const users = [
      { id: S.corporate, email: SEED_EMAILS.corporate, fullName: 'Morgan Corporate', role: UserRole.CORPORATE_ADMIN, companyId: null },
      { id: S.adminA, email: SEED_EMAILS.adminA, fullName: 'Nora Northwind', role: UserRole.COMPANY_ADMIN, companyId: S.companyA },
      { id: S.adminB, email: SEED_EMAILS.adminB, fullName: 'Sam Summit', role: UserRole.COMPANY_ADMIN, companyId: S.companyB },
      { id: S.techA1, email: SEED_EMAILS.techA1, fullName: 'Alex Rivera', role: UserRole.TECHNICIAN, companyId: S.companyA },
      { id: S.techA2, email: SEED_EMAILS.techA2, fullName: 'Bea Lindqvist', role: UserRole.TECHNICIAN, companyId: S.companyA },
      { id: S.techB1, email: SEED_EMAILS.techB1, fullName: 'Carlos Mendes', role: UserRole.TECHNICIAN, companyId: S.companyB },
      { id: S.techB2, email: SEED_EMAILS.techB2, fullName: 'Dana Okafor', role: UserRole.TECHNICIAN, companyId: S.companyB },
    ];
    for (const u of users) await tx.user.upsert({ where: { id: u.id }, update: {}, create: { ...u, passwordHash } });

    // ---- Customers (3 per company) ------------------------------------------------------
    const customers = [
      { n: 1, companyId: S.companyA, fullName: 'Harbor View Apartments LLC', email: 'office@harborview.example', phone: '+1 555 0101', address: '12 Harbor Rd' },
      { n: 2, companyId: S.companyA, fullName: 'Greta Hollis', email: 'greta.hollis@mail.example', phone: '+1 555 0102', address: '48 Elm Street' },
      { n: 3, companyId: S.companyA, fullName: 'Pinecrest Dental Clinic', email: 'admin@pinecrest.example', phone: '+1 555 0103', address: '7 Pine Ave' },
      { n: 4, companyId: S.companyB, fullName: 'Lakeside Office Park', email: 'facilities@lakeside.example', phone: '+1 555 0201', address: '300 Lake Blvd' },
      { n: 5, companyId: S.companyB, fullName: 'Oliver Brandt', email: 'oliver.brandt@mail.example', phone: '+1 555 0202', address: '19 Birch Lane' },
      { n: 6, companyId: S.companyB, fullName: 'Copperleaf Bakery', email: 'hello@copperleaf.example', phone: '+1 555 0203', address: '5 Market Square' },
    ];
    for (const { n, ...c } of customers) {
      await tx.customer.upsert({ where: { id: S.customer(n) }, update: {}, create: { id: S.customer(n), ...c } });
    }

    // ---- Properties (4 per company) -------------------------------------------------------
    const properties = [
      { n: 1, companyId: S.companyA, customer: 1, name: 'Harbor View – Building A', address: '12 Harbor Rd', city: 'Bayport', state: 'CA', postalCode: '90001' },
      { n: 2, companyId: S.companyA, customer: 1, name: 'Harbor View – Building B', address: '14 Harbor Rd', city: 'Bayport', state: 'CA', postalCode: '90001' },
      { n: 3, companyId: S.companyA, customer: 2, name: 'Hollis Residence', address: '48 Elm Street', city: 'Bayport', state: 'CA', postalCode: '90002' },
      { n: 4, companyId: S.companyA, customer: 3, name: 'Pinecrest Clinic', address: '7 Pine Ave', city: 'Maple Falls', state: 'CA', postalCode: '90010' },
      { n: 5, companyId: S.companyB, customer: 4, name: 'Lakeside Tower 1', address: '300 Lake Blvd', city: 'Riverton', state: 'OR', postalCode: '97001' },
      { n: 6, companyId: S.companyB, customer: 4, name: 'Lakeside Tower 2', address: '302 Lake Blvd', city: 'Riverton', state: 'OR', postalCode: '97001' },
      { n: 7, companyId: S.companyB, customer: 5, name: 'Brandt Family Home', address: '19 Birch Lane', city: 'Riverton', state: 'OR', postalCode: '97003' },
      { n: 8, companyId: S.companyB, customer: 6, name: 'Copperleaf Bakery', address: '5 Market Square', city: 'Old Town', state: 'OR', postalCode: '97010' },
    ];
    for (const { n, customer, ...p } of properties) {
      await tx.property.upsert({
        where: { id: S.property(n) },
        update: {},
        create: { id: S.property(n), customerId: S.customer(customer), description: null, ...p },
      });
    }

    // ---- Work orders (6 per company, all four statuses) ------------------------------------
    const { NEW, SCHEDULED, IN_PROGRESS, COMPLETED } = WorkOrderStatus;
    const { LOW, MEDIUM, HIGH, URGENT } = WorkOrderPriority;
    const workOrders = [
      { n: 1, companyId: S.companyA, createdById: S.adminA, property: 1, tech: S.techA1, status: NEW, priority: MEDIUM, day: null, title: 'Replace hallway light fixtures', description: 'Three fixtures on floor 2 flicker constantly.' },
      { n: 2, companyId: S.companyA, createdById: S.adminA, property: 2, tech: S.techA1, status: SCHEDULED, priority: HIGH, day: 2, title: 'Boiler annual service', description: 'Annual inspection and service of the central boiler.' },
      { n: 3, companyId: S.companyA, createdById: S.adminA, property: 3, tech: S.techA2, status: IN_PROGRESS, priority: URGENT, day: 0, title: 'Kitchen sink leak', description: 'Water leaking under the kitchen sink; cabinet floor damaged.' },
      { n: 4, companyId: S.companyA, createdById: S.adminA, property: 4, tech: S.techA2, status: COMPLETED, priority: LOW, day: -5, title: 'Repaint reception area', description: 'Touch up scuffed walls in reception.' },
      { n: 5, companyId: S.companyA, createdById: S.corporate, property: 4, tech: null, status: NEW, priority: HIGH, day: null, title: 'Inspect HVAC filters', description: 'Quarterly filter inspection for the clinic.' },
      { n: 6, companyId: S.companyA, createdById: S.adminA, property: 1, tech: S.techA1, status: SCHEDULED, priority: MEDIUM, day: 6, title: 'Gutter cleaning', description: 'Clear gutters and downspouts before the rainy season.' },
      { n: 7, companyId: S.companyB, createdById: S.adminB, property: 5, tech: S.techB1, status: NEW, priority: LOW, day: null, title: 'Lobby door closer adjustment', description: 'Front door slams shut; adjust the closer.' },
      { n: 8, companyId: S.companyB, createdById: S.adminB, property: 6, tech: S.techB1, status: SCHEDULED, priority: MEDIUM, day: 3, title: 'Elevator pit inspection', description: 'Routine inspection with the elevator contractor.' },
      { n: 9, companyId: S.companyB, createdById: S.adminB, property: 7, tech: S.techB2, status: IN_PROGRESS, priority: HIGH, day: -1, title: 'No hot water', description: 'Water heater not producing hot water.' },
      { n: 10, companyId: S.companyB, createdById: S.adminB, property: 8, tech: S.techB2, status: COMPLETED, priority: URGENT, day: -3, title: 'Walk-in freezer alarm', description: 'Freezer temperature alarm triggered overnight.' },
      { n: 11, companyId: S.companyB, createdById: S.corporate, property: 8, tech: null, status: NEW, priority: MEDIUM, day: null, title: 'Replace exterior signage lights', description: 'Two bulbs out on the bakery sign.' },
      { n: 12, companyId: S.companyB, createdById: S.adminB, property: 5, tech: S.techB1, status: COMPLETED, priority: MEDIUM, day: -10, title: 'Fire extinguisher check', description: 'Annual fire extinguisher inspection on all floors.' },
    ];
    for (const w of workOrders) {
      const completed = w.status === COMPLETED;
      await tx.workOrder.upsert({
        where: { id: S.workOrder(w.n) },
        update: {},
        create: {
          id: S.workOrder(w.n),
          companyId: w.companyId,
          propertyId: S.property(w.property),
          assignedTechnicianId: w.tech,
          createdById: w.createdById,
          title: w.title,
          description: w.description,
          status: w.status,
          priority: w.priority,
          scheduledDate: w.day === null ? null : dayOffset(w.day),
          technicianNotes: w.status === IN_PROGRESS || completed ? 'Parts ordered, on site.' : null,
          completionNotes: completed ? 'Work completed and verified with the customer.' : null,
          completedAt: completed ? dayOffset((w.day ?? 0) + 1) : null,
        },
      });
    }
  });
}

import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, createTestApp, loginAs, resetDatabase, SEED_EMAILS, SEED_IDS } from './helpers';

/** Company A = Northwind (customers 1-3, properties 1-4, work orders 1-6); Company B = Summit (4-6, 5-8, 7-12). */
describe('Multi-company isolation', () => {
  let app: INestApplication;
  let prisma: PrismaClient;

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDatabase(prisma);
    app = await createTestApp();
  });
  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
  });

  describe('corporate administrator', () => {
    it('sees customers, properties and work orders of both companies', async () => {
      const agent = await loginAs(app, SEED_EMAILS.corporate);
      const customers = await agent.get('/api/customers?pageSize=100').expect(200);
      expect(customers.body.total).toBe(6);
      expect(new Set(customers.body.items.map((c: { companyId: string }) => c.companyId))).toEqual(
        new Set([SEED_IDS.companyA, SEED_IDS.companyB]),
      );
      expect((await agent.get('/api/properties?pageSize=100').expect(200)).body.total).toBe(8);
      expect((await agent.get('/api/work-orders?pageSize=100').expect(200)).body.total).toBe(12);
      expect((await agent.get('/api/companies').expect(200)).body).toHaveLength(2);
    });

    it('can narrow to one company and read/update records in either company', async () => {
      const agent = await loginAs(app, SEED_EMAILS.corporate);
      const onlyB = await agent.get(`/api/work-orders?companyId=${SEED_IDS.companyB}`).expect(200);
      expect(onlyB.body.total).toBe(6);
      await agent.get(`/api/customers/${SEED_IDS.customer(1)}`).expect(200);
      await agent.patch(`/api/customers/${SEED_IDS.customer(5)}`).send({ phone: '+1 555 9999' }).expect(200);
    });
  });

  describe('company administrator', () => {
    it('only sees records of their own company', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      const customers = await agent.get('/api/customers?pageSize=100').expect(200);
      expect(customers.body.total).toBe(3);
      expect(customers.body.items.every((c: { companyId: string }) => c.companyId === SEED_IDS.companyA)).toBe(true);
      expect((await agent.get('/api/properties?pageSize=100').expect(200)).body.total).toBe(4);
      expect((await agent.get('/api/work-orders?pageSize=100').expect(200)).body.total).toBe(6);
      const companies = (await agent.get('/api/companies').expect(200)).body;
      expect(companies.map((c: { id: string }) => c.id)).toEqual([SEED_IDS.companyA]);
    });

    it('cannot widen the scope with ?companyId=<other company>', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      expect((await agent.get(`/api/customers?companyId=${SEED_IDS.companyB}`).expect(200)).body.total).toBe(0);
      expect((await agent.get(`/api/work-orders?companyId=${SEED_IDS.companyB}`).expect(200)).body.total).toBe(0);
      expect((await agent.get(`/api/users/technicians?companyId=${SEED_IDS.companyB}`).expect(200)).body).toHaveLength(0);
    });

    it('gets 404 for cross-company GET requests', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.get(`/api/customers/${SEED_IDS.customer(4)}`).expect(404);
      await agent.get(`/api/properties/${SEED_IDS.property(5)}`).expect(404);
      await agent.get(`/api/work-orders/${SEED_IDS.workOrder(7)}`).expect(404);
    });

    it('gets 404 for cross-company PATCH requests and nothing changes in the database', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.patch(`/api/customers/${SEED_IDS.customer(4)}`).send({ fullName: 'Hijacked' }).expect(404);
      await agent.patch(`/api/properties/${SEED_IDS.property(5)}`).send({ name: 'Hijacked' }).expect(404);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(7)}`).send({ title: 'Hijacked' }).expect(404);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(7)}/progress`).send({ technicianNotes: 'x' }).expect(404);

      expect((await prisma.customer.findUniqueOrThrow({ where: { id: SEED_IDS.customer(4) } })).fullName).not.toBe('Hijacked');
      expect((await prisma.property.findUniqueOrThrow({ where: { id: SEED_IDS.property(5) } })).name).not.toBe('Hijacked');
      expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: SEED_IDS.workOrder(7) } })).title).not.toBe('Hijacked');
    });

    it('cannot create records in another company', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.post('/api/customers').send({ companyId: SEED_IDS.companyB, fullName: 'Intruder' }).expect(403);
    });

    it('cannot change company ownership through update endpoints', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.patch(`/api/customers/${SEED_IDS.customer(1)}`).send({ companyId: SEED_IDS.companyB }).expect(400);
      await agent.patch(`/api/properties/${SEED_IDS.property(1)}`).send({ companyId: SEED_IDS.companyB }).expect(400);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(1)}`).send({ companyId: SEED_IDS.companyB }).expect(400);
      expect((await prisma.customer.findUniqueOrThrow({ where: { id: SEED_IDS.customer(1) } })).companyId).toBe(SEED_IDS.companyA);
    });
  });

  describe('technician', () => {
    it('only sees work orders assigned to them', async () => {
      const agent = await loginAs(app, SEED_EMAILS.techA1);
      const res = await agent.get('/api/work-orders?pageSize=100').expect(200);
      expect(res.body.total).toBeGreaterThan(0);
      expect(res.body.items.every((w: { assignedTechnicianId: string }) => w.assignedTechnicianId === SEED_IDS.techA1)).toBe(true);
    });

    it("cannot read or update another technician's work order (same company)", async () => {
      const agent = await loginAs(app, SEED_EMAILS.techA1);
      // Work order 3 belongs to company A but is assigned to techA2.
      await agent.get(`/api/work-orders/${SEED_IDS.workOrder(3)}`).expect(404);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(3)}/progress`).send({ status: 'COMPLETED', completionNotes: 'x' }).expect(404);
      // Unassigned work order 5 is not visible either.
      await agent.get(`/api/work-orders/${SEED_IDS.workOrder(5)}`).expect(404);
      expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: SEED_IDS.workOrder(3) } })).status).toBe('IN_PROGRESS');
    });

    it('cannot access other companies or admin-only resources', async () => {
      const agent = await loginAs(app, SEED_EMAILS.techA1);
      await agent.get(`/api/work-orders/${SEED_IDS.workOrder(8)}`).expect(404);
      await agent.get('/api/customers').expect(403);
      await agent.get('/api/properties').expect(403);
      await agent.get('/api/users/technicians').expect(403);
    });
  });

  describe('dashboard', () => {
    it('is scoped per role', async () => {
      const corporate = (await (await loginAs(app, SEED_EMAILS.corporate)).get('/api/dashboard').expect(200)).body;
      const adminA = (await (await loginAs(app, SEED_EMAILS.adminA)).get('/api/dashboard').expect(200)).body;
      const adminB = (await (await loginAs(app, SEED_EMAILS.adminB)).get('/api/dashboard').expect(200)).body;
      const techA1 = (await (await loginAs(app, SEED_EMAILS.techA1)).get('/api/dashboard').expect(200)).body;

      expect(corporate.totalWorkOrders).toBe(12);
      expect(corporate.customers).toBe(6);
      expect(adminA.totalWorkOrders).toBe(6);
      expect(adminA.customers).toBe(3);
      expect(adminA.properties).toBe(4);
      expect(adminB.totalWorkOrders).toBe(6);

      const techA1Count = await prisma.workOrder.count({ where: { assignedTechnicianId: SEED_IDS.techA1 } });
      expect(techA1.totalWorkOrders).toBe(techA1Count);
      expect(techA1.customers).toBeNull();
      expect(techA1.unassigned).toBe(0);
    });

    it('does not let a company admin read another company via ?companyId', async () => {
      const adminA = await loginAs(app, SEED_EMAILS.adminA);
      const res = await adminA.get(`/api/dashboard?companyId=${SEED_IDS.companyB}`).expect(200);
      expect(res.body.totalWorkOrders).toBe(0);
      expect(res.body.customers).toBe(0);
    });
  });
});

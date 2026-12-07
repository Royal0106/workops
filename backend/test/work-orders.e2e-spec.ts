import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, createTestApp, loginAs, resetDatabase, SEED_EMAILS, SEED_IDS } from './helpers';

describe('Customers, properties and work orders (API)', () => {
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

  describe('customers', () => {
    it('company admin creates and edits a customer in their own company', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      const created = await agent
        .post('/api/customers')
        .send({ fullName: '  Riverside Gym  ', email: 'front@riverside.example', phone: '+1 555 0300' })
        .expect(201);
      expect(created.body).toMatchObject({ fullName: 'Riverside Gym', companyId: SEED_IDS.companyA });

      const updated = await agent.patch(`/api/customers/${created.body.id}`).send({ address: '1 River Rd', email: '' }).expect(200);
      expect(updated.body).toMatchObject({ address: '1 River Rd', email: null });
    });

    it('validates input', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.post('/api/customers').send({ fullName: '' }).expect(400);
      await agent.post('/api/customers').send({ fullName: 'X', email: 'not-an-email' }).expect(400);
      await agent.post('/api/customers').send({ fullName: 'X', unexpected: true }).expect(400);
    });

    it('corporate admin must specify the company for a new customer', async () => {
      const agent = await loginAs(app, SEED_EMAILS.corporate);
      await agent.post('/api/customers').send({ fullName: 'No company' }).expect(403);
      await agent.post('/api/customers').send({ fullName: 'Summit client', companyId: SEED_IDS.companyB }).expect(201);
    });
  });

  describe('cross-company associations', () => {
    it("rejects a property that references another company's customer", async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.post('/api/properties').send({ customerId: SEED_IDS.customer(4), name: 'Bad', address: '1 Bad St' }).expect(400);
      await agent.patch(`/api/properties/${SEED_IDS.property(1)}`).send({ customerId: SEED_IDS.customer(4) }).expect(400);
      // Corporate admin explicitly mixing companies is rejected by the database too.
      const corporate = await loginAs(app, SEED_EMAILS.corporate);
      await corporate
        .post('/api/properties')
        .send({ companyId: SEED_IDS.companyA, customerId: SEED_IDS.customer(4), name: 'Bad', address: '1 Bad St' })
        .expect(400);
    });

    it("rejects a work order that references another company's property", async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.post('/api/work-orders').send({ propertyId: SEED_IDS.property(5), title: 'Bad', description: 'Bad' }).expect(400);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(1)}`).send({ propertyId: SEED_IDS.property(5) }).expect(400);
      const corporate = await loginAs(app, SEED_EMAILS.corporate);
      await corporate
        .post('/api/work-orders')
        .send({ companyId: SEED_IDS.companyA, propertyId: SEED_IDS.property(5), title: 'Bad', description: 'Bad' })
        .expect(400);
    });

    it('rejects assigning a technician from another company', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      const res = await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(1)}`).send({ assignedTechnicianId: SEED_IDS.techB1 }).expect(400);
      expect(JSON.stringify(res.body)).not.toMatch(/SELECT|INSERT|UPDATE|constraint_name|prisma/i);
      const corporate = await loginAs(app, SEED_EMAILS.corporate);
      await corporate.patch(`/api/work-orders/${SEED_IDS.workOrder(1)}`).send({ assignedTechnicianId: SEED_IDS.techB1 }).expect(400);
      expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: SEED_IDS.workOrder(1) } })).assignedTechnicianId).toBe(SEED_IDS.techA1);
    });

    it('rejects assigning a user who is not a technician, or an inactive technician', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(5)}`).send({ assignedTechnicianId: SEED_IDS.adminA }).expect(400);
      await prisma.user.update({ where: { id: SEED_IDS.techA2 }, data: { isActive: false } });
      await agent.patch(`/api/work-orders/${SEED_IDS.workOrder(5)}`).send({ assignedTechnicianId: SEED_IDS.techA2 }).expect(400);
      await prisma.user.update({ where: { id: SEED_IDS.techA2 }, data: { isActive: true } });
      expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: SEED_IDS.workOrder(5) } })).assignedTechnicianId).toBeNull();
    });
  });

  describe('work order lifecycle', () => {
    it('admin creates, schedules and assigns a work order', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      const created = await agent
        .post('/api/work-orders')
        .send({ propertyId: SEED_IDS.property(3), title: 'Fix fence', description: 'Loose fence panel', priority: 'LOW' })
        .expect(201);
      expect(created.body).toMatchObject({ status: 'NEW', companyId: SEED_IDS.companyA, createdById: SEED_IDS.adminA, assignedTechnicianId: null });

      const scheduled = await agent
        .patch(`/api/work-orders/${created.body.id}`)
        .send({ scheduledDate: '2030-01-15', assignedTechnicianId: SEED_IDS.techA2, status: 'SCHEDULED' })
        .expect(200);
      expect(scheduled.body).toMatchObject({ status: 'SCHEDULED', assignedTechnicianId: SEED_IDS.techA2 });
      expect(scheduled.body.scheduledDate).toMatch(/^2030-01-15/);
    });

    it('rejects missing and impossible dates without changing the work order', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminA);
      const created = await agent
        .post('/api/work-orders')
        .send({ propertyId: SEED_IDS.property(3), title: 'Validate schedule', description: 'Scheduling validation' })
        .expect(201);

      await agent.patch(`/api/work-orders/${created.body.id}`).send({ status: 'SCHEDULED', scheduledDate: null }).expect(400);
      await agent.patch(`/api/work-orders/${created.body.id}`).send({ scheduledDate: '2030-02-31' }).expect(400);
      let row = await prisma.workOrder.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(row.status).toBe('NEW');
      expect(row.scheduledDate).toBeNull();

      const scheduled = await agent
        .patch(`/api/work-orders/${created.body.id}`)
        .send({ scheduledDate: '2030-02-28' })
        .expect(200);
      expect(scheduled.body.status).toBe('SCHEDULED');
      expect(scheduled.body.scheduledDate).toMatch(/^2030-02-28/);

      await agent.patch(`/api/work-orders/${created.body.id}`).send({ scheduledDate: null }).expect(400);
      row = await prisma.workOrder.findUniqueOrThrow({ where: { id: created.body.id } });
      expect(row.status).toBe('SCHEDULED');
      expect(row.scheduledDate).not.toBeNull();
    });

    it("corporate admin may omit companyId; it is taken from the property's company", async () => {
      const agent = await loginAs(app, SEED_EMAILS.corporate);
      const res = await agent
        .post('/api/work-orders')
        .send({ propertyId: SEED_IDS.property(6), title: 'Window repair', description: 'Cracked pane', scheduledDate: '2030-02-01', assignedTechnicianId: SEED_IDS.techB2 })
        .expect(201);
      expect(res.body).toMatchObject({ companyId: SEED_IDS.companyB, status: 'SCHEDULED' });
    });

    it('technician starts and completes their own work order', async () => {
      const agent = await loginAs(app, SEED_EMAILS.techA1);
      const id = SEED_IDS.workOrder(2); // SCHEDULED, assigned to techA1
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'IN_PROGRESS', technicianNotes: 'On site' }).expect(200);
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'COMPLETED' }).expect(400); // notes required
      const done = await agent
        .patch(`/api/work-orders/${id}/progress`)
        .send({ status: 'COMPLETED', completionNotes: 'Boiler serviced, pressure OK' })
        .expect(200);
      expect(done.body).toMatchObject({ status: 'COMPLETED', completionNotes: 'Boiler serviced, pressure OK' });
      expect(done.body.completedAt).toBeTruthy();
      // Completed work cannot be edited or reopened by the technician.
      await agent.patch(`/api/work-orders/${id}/progress`).send({ technicianNotes: 'late edit' }).expect(409);
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'IN_PROGRESS' }).expect(409);
    });

    it('technician cannot change scheduling, assignment or arbitrary statuses', async () => {
      const agent = await loginAs(app, SEED_EMAILS.techA1);
      const id = SEED_IDS.workOrder(6); // SCHEDULED, assigned to techA1
      await agent.patch(`/api/work-orders/${id}`).send({ scheduledDate: '2031-01-01' }).expect(403);
      await agent.patch(`/api/work-orders/${id}`).send({ assignedTechnicianId: SEED_IDS.techA2 }).expect(403);
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'NEW' }).expect(403);
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'SCHEDULED' }).expect(403);
      await agent.patch(`/api/work-orders/${id}/progress`).send({ scheduledDate: '2031-01-01' }).expect(400); // not whitelisted
      await agent.patch(`/api/work-orders/${id}/progress`).send({ status: 'COMPLETED', completionNotes: 'skip' }).expect(409); // must start first
      await agent.post('/api/work-orders').send({ propertyId: SEED_IDS.property(1), title: 'x', description: 'x' }).expect(403);
      const row = await prisma.workOrder.findUniqueOrThrow({ where: { id } });
      expect(row.status).toBe('SCHEDULED');
      expect(row.assignedTechnicianId).toBe(SEED_IDS.techA1);
    });

    it('admin completes a work order and completedAt is cleared when reopened', async () => {
      const agent = await loginAs(app, SEED_EMAILS.adminB);
      const id = SEED_IDS.workOrder(9);
      const done = await agent.patch(`/api/work-orders/${id}`).send({ status: 'COMPLETED', completionNotes: 'Replaced heating element' }).expect(200);
      expect(done.body.completedAt).toBeTruthy();
      const reopened = await agent.patch(`/api/work-orders/${id}`).send({ status: 'IN_PROGRESS' }).expect(200);
      expect(reopened.body.completedAt).toBeNull();
    });

    it('filters the list by status', async () => {
      const agent = await loginAs(app, SEED_EMAILS.corporate);
      const res = await agent.get('/api/work-orders?status=NEW&pageSize=100').expect(200);
      expect(res.body.items.every((w: { status: string }) => w.status === 'NEW')).toBe(true);
    });
  });
});

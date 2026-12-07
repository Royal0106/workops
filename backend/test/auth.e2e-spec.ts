import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, createTestApp, loginAs, resetDatabase, SEED_EMAILS, SEED_IDS, TEST_PASSWORD } from './helpers';

describe('Authentication', () => {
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

  it('logs in with valid credentials and sets an HTTP-only, SameSite=Strict cookie', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.adminA, password: TEST_PASSWORD })
      .expect(200);
    expect(res.body).toMatchObject({ email: SEED_EMAILS.adminA, role: 'COMPANY_ADMIN', companyId: SEED_IDS.companyA });
    expect(res.body.passwordHash).toBeUndefined();
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';');
    expect(cookie).toMatch(/workops_token=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('accepts e-mail addresses case-insensitively', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.adminA.toUpperCase(), password: TEST_PASSWORD })
      .expect(200);
  });

  it('rejects a wrong password with a generic message', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.adminA, password: 'wrong-password' })
      .expect(401);
    expect(res.body.message).toBe('Invalid email or password');
  });

  it('rejects inactive users', async () => {
    await prisma.user.update({ where: { id: SEED_IDS.techB2 }, data: { isActive: false } });
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.techB2, password: TEST_PASSWORD })
      .expect(401);
    await prisma.user.update({ where: { id: SEED_IDS.techB2 }, data: { isActive: true } });
  });

  it.each(['/api/auth/me', '/api/work-orders', '/api/customers', '/api/properties', '/api/dashboard', '/api/companies'])(
    'rejects unauthenticated GET %s with 401',
    async (path) => {
      await request(app.getHttpServer()).get(path).expect(401);
    },
  );

  it('rejects a forged token', async () => {
    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', 'workops_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.invalid')
      .expect(401);
  });

  it('rejects an expired token', async () => {
    const now = Math.floor(Date.now() / 1000);
    const jwt = new JwtService({ secret: process.env.JWT_SECRET, signOptions: { algorithm: 'HS256' } });
    const token = jwt.sign({ sub: SEED_IDS.adminA, iat: now - 120, exp: now - 60 });
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', `workops_token=${token}`).expect(401);
  });

  it('rejects an existing session after the user is deactivated', async () => {
    const agent = await loginAs(app, SEED_EMAILS.techA1);
    await prisma.user.update({ where: { id: SEED_IDS.techA1 }, data: { isActive: false } });
    try {
      await agent.get('/api/auth/me').expect(401);
    } finally {
      await prisma.user.update({ where: { id: SEED_IDS.techA1 }, data: { isActive: true } });
    }
  });

  it('rejects an existing session after the company is deactivated', async () => {
    const agent = await loginAs(app, SEED_EMAILS.adminA);
    await prisma.company.update({ where: { id: SEED_IDS.companyA }, data: { isActive: false } });
    try {
      await agent.get('/api/auth/me').expect(401);
    } finally {
      await prisma.company.update({ where: { id: SEED_IDS.companyA }, data: { isActive: true } });
    }
  });

  it('rejects a credentialed mutation from a foreign Origin without changing data', async () => {
    const agent = await loginAs(app, SEED_EMAILS.adminA);
    const before = await prisma.customer.findUniqueOrThrow({ where: { id: SEED_IDS.customer(1) } });
    await agent
      .patch(`/api/customers/${SEED_IDS.customer(1)}`)
      .set('Origin', 'https://evil.example')
      .send({ fullName: 'CSRF mutation' })
      .expect(403);
    const after = await prisma.customer.findUniqueOrThrow({ where: { id: SEED_IDS.customer(1) } });
    expect(after.fullName).toBe(before.fullName);
  });

  it('returns the current user and logs out', async () => {
    const agent = await loginAs(app, SEED_EMAILS.corporate);
    const me = await agent.get('/api/auth/me').expect(200);
    expect(me.body).toMatchObject({ role: 'CORPORATE_ADMIN', companyId: null });
    await agent.post('/api/auth/logout').expect(204);
    await agent.get('/api/auth/me').expect(401);
  });

  it('rejects state-changing requests from a foreign Origin (CSRF defence)', async () => {
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: SEED_EMAILS.adminA, password: TEST_PASSWORD })
      .expect(403);
  });
});

import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, createTestApp, resetDatabase, SEED_EMAILS, TEST_PASSWORD } from './helpers';

describe('Production authentication cookie', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  const keys = ['NODE_ENV', 'APP_ORIGIN', 'COOKIE_SECURE'] as const;
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  beforeAll(async () => {
    prisma = createPrisma();
    await resetDatabase(prisma);
    process.env.NODE_ENV = 'production';
    process.env.APP_ORIGIN = 'https://workops.example';
    delete process.env.COOKIE_SECURE;
    app = await createTestApp();
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('sets the Secure flag in production', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.adminA, password: TEST_PASSWORD })
      .expect(200);
    const cookie = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join(';');
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Secure/i);
  });
});

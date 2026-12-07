import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaClient } from '../src/generated/prisma/client';
import { createPrisma, createTestApp, resetDatabase, SEED_EMAILS } from './helpers';

describe('Login rate limiting', () => {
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

  it('rejects the sixth login attempt from one client within a minute', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: SEED_EMAILS.adminA, password: 'wrong-password' })
        .expect(401);
    }
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: SEED_EMAILS.adminA, password: 'wrong-password' })
      .expect(429);
  });
});

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import TestAgent from 'supertest/lib/agent';
import { configureApp } from '../src/app.setup';
import { PrismaClient } from '../src/generated/prisma/client';
import { SEED_EMAILS, SEED_IDS, seedDemoData } from '../src/prisma/seed-data';
import { getSafeTestDatabaseUrl } from './db-safety';

export const TEST_PASSWORD = 'Integration-Test-Pass-1';
export { SEED_EMAILS, SEED_IDS };

export function createPrisma(): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: getSafeTestDatabaseUrl() }) });
}

/** Empties the TEST database and re-seeds the fictional demo data. Guarded by getSafeTestDatabaseUrl(). */
export async function resetDatabase(prisma: PrismaClient): Promise<void> {
  const [{ db }] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
  if (!db.endsWith('_test')) throw new Error(`Refusing to truncate non-test database "${db}"`);
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "work_orders", "properties", "customers", "users", "companies" RESTART IDENTITY CASCADE',
  );
  await seedDemoData(prisma, TEST_PASSWORD);
}

export async function createTestApp(): Promise<INestApplication> {
  const { AppModule } = await import('../src/app.module');
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: ['error'] });
  configureApp(app);
  await app.init();
  return app;
}

let loginAgentNumber = 0;

/** Returns a Supertest agent that keeps the HTTP-only auth cookie between requests. */
export async function loginAs(app: INestApplication, email: string): Promise<TestAgent> {
  const agent = request.agent(app.getHttpServer());
  loginAgentNumber += 1;
  const testClientIp = `198.51.100.${(loginAgentNumber % 200) + 1}`;
  await agent.post('/api/auth/login').set('X-Forwarded-For', testClientIp).send({ email, password: TEST_PASSWORD }).expect(200);
  return agent;
}

/** Asserts a raw DB operation is rejected and that the error mentions the expected rule. */
export async function expectDbRejection(operation: Promise<unknown>, expected: RegExp): Promise<void> {
  let error: unknown;
  try {
    await operation;
  } catch (e) {
    error = e;
  }
  expect(error).toBeDefined();
  const text = [String(error), JSON.stringify(error, Object.getOwnPropertyNames(error ?? {}))].join(' ');
  expect(text).toMatch(expected);
}

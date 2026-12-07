import 'dotenv/config';
import { execSync } from 'node:child_process';
import { migrateWithPg } from '../scripts/migrate-with-pg';
import { getSafeTestDatabaseUrl } from './db-safety';

/**
 * Applies the REAL committed migrations (same SQL as production) to the dedicated test database.
 * Uses `prisma migrate deploy`; if Prisma's native schema engine cannot run on this machine
 * (see scripts/migrate-with-pg.ts), falls back to applying the same migration files with `pg`.
 */
export default async function globalSetup(): Promise<void> {
  const testUrl = getSafeTestDatabaseUrl();
  try {
    execSync('npx prisma migrate deploy', { stdio: 'pipe', env: { ...process.env, DATABASE_URL: testUrl } });
  } catch {
    console.warn('\n[global-setup] `prisma migrate deploy` failed; applying migrations with the pg fallback runner.');
    await migrateWithPg(testUrl, (msg) => console.warn(`[global-setup] ${msg}`));
  }
}

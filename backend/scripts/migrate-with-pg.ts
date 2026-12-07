/**
 * Fallback migration runner: `npm run db:migrate:deploy:pg`
 *
 * WHY THIS EXISTS: on the development machine (Windows 11 build 26300) Prisma 7.10.1's native
 * schema engine (`schema-engine-windows.exe`) crashes with 0xC0000005 (access violation) as soon
 * as it opens a database connection, so `prisma migrate deploy` cannot run there. The Prisma
 * runtime client is unaffected (it uses the JavaScript `pg` driver adapter).
 *
 * WHAT IT DOES: applies the SAME committed files in prisma/migrations/<name>/migration.sql, in
 * order, each in its own transaction, and records them in Prisma's own `_prisma_migrations` table
 * (same columns, SHA-256 checksum of the file). `prisma migrate deploy` / `migrate status` on a
 * working engine (Linux Docker image, Railway, CI) therefore treat them as already applied.
 *
 * It never drops or resets anything; already-applied migrations are skipped, and a migration
 * whose file changed after being applied aborts the run (same rule as Prisma).
 */
import 'dotenv/config';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from 'pg';

const MIGRATIONS_DIR = join(__dirname, '..', 'prisma', 'migrations');

export async function migrateWithPg(connectionString: string, log = console.log): Promise<string[]> {
  const client = new Client({ connectionString });
  await client.connect();
  const applied: string[] = [];
  try {
    // Serialise concurrent runners (same idea as Prisma's advisory lock).
    await client.query('SELECT pg_advisory_lock(72707369)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id"                  VARCHAR(36) PRIMARY KEY NOT NULL,
        "checksum"            VARCHAR(64) NOT NULL,
        "finished_at"         TIMESTAMPTZ,
        "migration_name"      VARCHAR(255) NOT NULL,
        "logs"                TEXT,
        "rolled_back_at"      TIMESTAMPTZ,
        "started_at"          TIMESTAMPTZ NOT NULL DEFAULT now(),
        "applied_steps_count" INTEGER NOT NULL DEFAULT 0
      )`);

    const { rows } = await client.query<{ migration_name: string; checksum: string; finished_at: Date | null }>(
      'SELECT migration_name, checksum, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL',
    );
    const done = new Map(rows.map((r) => [r.migration_name, r]));

    const names = readdirSync(MIGRATIONS_DIR, { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join(MIGRATIONS_DIR, d.name, 'migration.sql')))
      .map((d) => d.name)
      .sort();

    for (const name of names) {
      const sql = readFileSync(join(MIGRATIONS_DIR, name, 'migration.sql'), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const previous = done.get(name);
      if (previous) {
        if (!previous.finished_at) throw new Error(`Migration ${name} previously failed; resolve it manually before continuing`);
        if (previous.checksum !== checksum) throw new Error(`Migration ${name} was modified after it was applied`);
        continue;
      }
      const id = randomUUID();
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query(
          `INSERT INTO "_prisma_migrations" (id, checksum, finished_at, migration_name, started_at, applied_steps_count)
           VALUES ($1, $2, now(), $3, now(), 1)`,
          [id, checksum, name],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${name} failed and was rolled back: ${(error as Error).message}`);
      }
      applied.push(name);
      log(`Applied migration ${name}`);
    }
    if (applied.length === 0) log('No pending migrations.');
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock(72707369)').catch(() => undefined);
    await client.end();
  }
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL is required');
    process.exit(1);
  }
  migrateWithPg(url).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}

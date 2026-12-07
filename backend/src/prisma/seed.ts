/**
 * Seed entry point.
 *   development: `npm run db:seed`       (prisma db seed -> tsx src/prisma/seed.ts)
 *   production:  `npm run db:seed:prod`  (node dist/prisma/seed.js; runs only if SEED_DEMO_DATA=true)
 * Demo passwords come from DEMO_USER_PASSWORD; nothing secret is hard-coded.
 */
import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { seedDemoData } from './seed-data';

async function main(): Promise<void> {
  const isProdRunner = process.argv.includes('--if-enabled');
  if (isProdRunner && process.env.SEED_DEMO_DATA !== 'true') {
    console.log('SEED_DEMO_DATA is not "true"; skipping demo seed.');
    return;
  }
  const url = process.env.DATABASE_URL;
  const password = process.env.DEMO_USER_PASSWORD;
  if (!url) throw new Error('DATABASE_URL is required');
  if (!password || password.length < 8 || /replace_with/.test(password)) {
    throw new Error('DEMO_USER_PASSWORD must be set to a real value of at least 8 characters');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  try {
    await seedDemoData(prisma, password);
    console.log('Demo data seeded (idempotent).');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

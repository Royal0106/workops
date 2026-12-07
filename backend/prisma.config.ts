// Prisma 7 configuration. Prisma 7 no longer reads the database URL from schema.prisma
// and no longer auto-loads .env files, so dotenv is loaded explicitly here.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // `npm run db:seed` -> `prisma db seed` -> runs this command.
    seed: 'tsx src/prisma/seed.ts',
  },
  datasource: {
    // process.env (instead of Prisma's env() helper, which throws when unset) so that
    // `prisma generate` works in Docker builds without a database URL. Commands that need a
    // database (migrate, seed, studio) fail with a clear connection error if it is missing.
    url: process.env.DATABASE_URL ?? '',
  },
});

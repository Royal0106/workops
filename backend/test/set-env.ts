// Runs in every test worker BEFORE any application module is imported.
import 'dotenv/config';
import { getSafeTestDatabaseUrl } from './db-safety';

const testUrl = getSafeTestDatabaseUrl();
process.env.ORIGINAL_DATABASE_URL ??= process.env.DATABASE_URL;
process.env.DATABASE_URL = testUrl; // the app under test only ever sees the test database
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET ??= 'test-only-secret-test-only-secret-1234';
process.env.JWT_EXPIRES_IN ??= '1h';
process.env.APP_ORIGIN ??= 'http://localhost:5173';

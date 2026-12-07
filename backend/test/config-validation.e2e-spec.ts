import { validateEnv } from '../src/config/env.validation';
import { getSafeTestDatabaseUrl } from './db-safety';

const productionEnv = {
  NODE_ENV: 'production',
  PORT: '3000',
  DATABASE_URL: 'postgresql://workops:password@db.example.com:5432/workops',
  JWT_SECRET: 'a-secure-test-value-with-at-least-32-characters',
  JWT_EXPIRES_IN: '1h',
  APP_ORIGIN: 'https://workops.example',
};

describe('Configuration validation', () => {
  const keys = ['DATABASE_URL', 'TEST_DATABASE_URL', 'ORIGINAL_DATABASE_URL', 'NODE_ENV'] as const;
  const original = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of keys) {
      if (original[key] === undefined) delete process.env[key];
      else process.env[key] = original[key];
    }
  });

  it('accepts a valid HTTPS production configuration', () => {
    expect(validateEnv(productionEnv).APP_ORIGIN).toBe('https://workops.example');
  });

  it('rejects disabling Secure cookies for a public production origin', () => {
    expect(() => validateEnv({ ...productionEnv, COOKIE_SECURE: 'false' })).toThrow(/COOKIE_SECURE=false/);
  });

  it('allows insecure cookies only for local HTTP testing', () => {
    const env = validateEnv({ ...productionEnv, APP_ORIGIN: 'http://localhost:3000', COOKIE_SECURE: 'false' });
    expect(env.COOKIE_SECURE).toBe('false');
  });

  it('rejects malformed origins and cookie flags', () => {
    expect(() => validateEnv({ ...productionEnv, APP_ORIGIN: 'https://workops.example/app' })).toThrow(/APP_ORIGIN/);
    expect(() => validateEnv({ ...productionEnv, COOKIE_SECURE: 'sometimes' })).toThrow(/COOKIE_SECURE/);
  });

  it('rejects identical development and test database URLs even when both end in _test', () => {
    const url = 'postgresql://tester:test@localhost:5432/workops_test';
    process.env.DATABASE_URL = url;
    process.env.ORIGINAL_DATABASE_URL = url;
    process.env.TEST_DATABASE_URL = url;
    process.env.NODE_ENV = 'development';
    expect(() => getSafeTestDatabaseUrl()).toThrow(/same database/);
  });

  it('accepts distinct development and test databases and rejects production tests', () => {
    process.env.DATABASE_URL = 'postgresql://tester:test@localhost:5432/workops';
    process.env.ORIGINAL_DATABASE_URL = process.env.DATABASE_URL;
    process.env.TEST_DATABASE_URL = 'postgresql://tester:test@localhost:5432/workops_test';
    process.env.NODE_ENV = 'development';
    expect(getSafeTestDatabaseUrl()).toBe(process.env.TEST_DATABASE_URL);
    process.env.NODE_ENV = 'production';
    expect(() => getSafeTestDatabaseUrl()).toThrow(/NODE_ENV=production/);
  });
});

/**
 * Guard rails so the test suite can never TRUNCATE a development or production database.
 * Tests run only if ALL of these hold:
 *   - TEST_DATABASE_URL is set,
 *   - its database name ends with "_test",
 *   - it is not the same database as DATABASE_URL,
 *   - NODE_ENV is not "production".
 */
export function getSafeTestDatabaseUrl(): string {
  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl) throw new Error('TEST_DATABASE_URL must be set to run integration tests');
  if (process.env.NODE_ENV === 'production') throw new Error('Refusing to run tests with NODE_ENV=production');

  const dbName = (url: string) => decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  const name = dbName(testUrl);
  if (!name.endsWith('_test')) {
    throw new Error(`Refusing to use "${name}" as a test database: its name must end with "_test"`);
  }
  const devUrl = process.env.ORIGINAL_DATABASE_URL ?? process.env.DATABASE_URL;
  if (devUrl) {
    const dev = new URL(devUrl);
    const test = new URL(testUrl);
    if (dev.host === test.host && dbName(devUrl) === name) {
      throw new Error('TEST_DATABASE_URL points at the same database as DATABASE_URL');
    }
  }
  return testUrl;
}

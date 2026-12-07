/**
 * Validates environment variables once at startup (wired into ConfigModule.forRoot).
 * The application refuses to boot with missing or unsafe configuration instead of
 * failing later on the first request.
 */
export interface AppEnv {
  NODE_ENV: 'development' | 'production' | 'test';
  PORT: number;
  DATABASE_URL: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  APP_ORIGIN: string;
  COOKIE_SECURE?: 'true' | 'false';
}

const PLACEHOLDER = /replace_with/i;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const errors: string[] = [];
  const str = (key: string): string => {
    const value = raw[key];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${key} is required`);
      return '';
    }
    return value.trim();
  };

  const nodeEnv = (raw.NODE_ENV as string) || 'development';
  if (!['development', 'production', 'test'].includes(nodeEnv)) {
    errors.push('NODE_ENV must be development, production or test');
  }

  const databaseUrl = str('DATABASE_URL');
  if (databaseUrl && !/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL must be a postgresql:// connection string');
  }

  const jwtSecret = str('JWT_SECRET');
  if (jwtSecret && nodeEnv === 'production' && (jwtSecret.length < 32 || PLACEHOLDER.test(jwtSecret))) {
    errors.push('JWT_SECRET must be a random value of at least 32 characters in production');
  }

  const jwtExpiresIn = (raw.JWT_EXPIRES_IN as string) || '1h';
  if (!/^\d+[smhd]$/.test(jwtExpiresIn)) {
    errors.push('JWT_EXPIRES_IN must look like 15m, 1h, 12h or 7d');
  }

  const port = Number(raw.PORT ?? 3000);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) errors.push('PORT must be between 1 and 65535');

  const appOrigin = str('APP_ORIGIN').replace(/\/$/, '');
  let parsedOrigin: URL | undefined;
  try {
    parsedOrigin = new URL(appOrigin);
    if (!['http:', 'https:'].includes(parsedOrigin.protocol) || parsedOrigin.origin !== appOrigin) {
      errors.push('APP_ORIGIN must be an HTTP(S) origin without a path, query or fragment');
    }
  } catch {
    errors.push('APP_ORIGIN must be a valid HTTP(S) origin');
  }

  const cookieSecure = typeof raw.COOKIE_SECURE === 'string' ? raw.COOKIE_SECURE.trim().toLowerCase() : '';
  if (cookieSecure && !['true', 'false'].includes(cookieSecure)) {
    errors.push('COOKIE_SECURE must be true or false');
  }
  const localHttp = parsedOrigin?.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(parsedOrigin.hostname);
  if (nodeEnv === 'production' && !localHttp && parsedOrigin?.protocol !== 'https:') {
    errors.push('APP_ORIGIN must use HTTPS in production except for local HTTP testing');
  }
  if (nodeEnv === 'production' && cookieSecure === 'false' && !localHttp) {
    errors.push('COOKIE_SECURE=false is allowed only for local HTTP testing');
  }

  if (errors.length) {
    throw new Error(`Invalid environment configuration:\n - ${errors.join('\n - ')}`);
  }

  return {
    NODE_ENV: nodeEnv as AppEnv['NODE_ENV'],
    PORT: port,
    DATABASE_URL: databaseUrl,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: jwtExpiresIn,
    APP_ORIGIN: appOrigin,
    COOKIE_SECURE: cookieSecure ? cookieSecure as 'true' | 'false' : undefined,
  };
}

/** Converts "1h" / "15m" / "7d" / "30s" to milliseconds (for the cookie maxAge). */
export function durationToMs(value: string): number {
  const match = /^(\d+)([smhd])$/.exec(value);
  if (!match) throw new Error(`Invalid duration: ${value}`);
  const unit = { s: 1_000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return Number(match[1]) * unit;
}

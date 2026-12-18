import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

const isProd = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test';

export const config = {
  isProd,
  isTest,
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/placementhub',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me',
  corsOrigin:
    process.env.CORS_ORIGIN ??
    (isProd && process.env.RENDER_EXTERNAL_HOSTNAME
      ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}`
      : 'http://localhost:5173'),
  allowedEmailDomain: (process.env.ALLOWED_EMAIL_DOMAIN ?? '').toLowerCase(),
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 10),
  cacheEnabled: process.env.CACHE_DISABLED !== '1',
  registerLimitPerHour: Number(process.env.REGISTER_LIMIT_PER_HOUR ?? (isTest ? 100000 : 100)),
  globalLimitPerMin: Number(process.env.GLOBAL_LIMIT_PER_MIN ?? (isTest ? 100000 : 300)),
};

if (isProd && !isTest) {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must be set in production');
  if (Boolean(process.env.UPSTASH_REDIS_REST_URL) !== Boolean(process.env.UPSTASH_REDIS_REST_TOKEN)) {
    throw new Error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set');
  }
  if (!process.env.REDIS_URL && !process.env.UPSTASH_REDIS_REST_URL) {
    throw new Error('Set REDIS_URL or both Upstash REST credentials in production');
  }
  if (!process.env.CORS_ORIGIN && !process.env.RENDER_EXTERNAL_HOSTNAME) {
    throw new Error('CORS_ORIGIN must be set in production');
  }
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET must be set in production');
  if (config.jwtSecret.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
  if (
    config.jwtSecret.includes('replace-with') ||
    config.jwtSecret === 'compose-secret-change-me-before-deploying' ||
    config.jwtSecret === 'dev-secret-change-me'
  ) {
    throw new Error('JWT_SECRET is still using a placeholder value');
  }
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error('PORT must be a valid TCP port');
  }
}

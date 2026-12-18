import { Redis as UpstashRedis } from '@upstash/redis';
import IORedis from 'ioredis';
import { config } from '../config';

const hasUpstashCredentials = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
);

export const upstashRedis =
  hasUpstashCredentials && !config.isTest
    ? new UpstashRedis({
        url: process.env.UPSTASH_REDIS_REST_URL!,
        token: process.env.UPSTASH_REDIS_REST_TOKEN!,
      })
    : null;

const localRedis = upstashRedis
  ? null
  : new IORedis(config.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false });

if (localRedis) {
  localRedis.on('error', (err) => {
    if (!config.isTest) console.error('[redis]', err.message);
  });
}

export const redis = {
  get: async (key: string): Promise<string | null> =>
    upstashRedis ? upstashRedis.get<string>(key) : localRedis!.get(key),

  set: async (key: string, value: string, mode: 'EX', ttlSec: number): Promise<string | null> =>
    upstashRedis
      ? upstashRedis.set(key, value, { ex: ttlSec })
      : localRedis!.set(key, value, mode, ttlSec),

  incr: async (key: string): Promise<number> =>
    upstashRedis ? upstashRedis.incr(key) : localRedis!.incr(key),

  eval: async (script: string, numKeys: number, ...args: Array<string | number>): Promise<unknown> => {
    if (!localRedis) throw new Error('Raw Redis scripts are unavailable with the Upstash adapter');
    return localRedis.eval(script, numKeys, ...args);
  },

  ping: async (): Promise<string> => (upstashRedis ? upstashRedis.ping() : localRedis!.ping()),

  quit: async (): Promise<string> => (upstashRedis ? 'OK' : localRedis!.quit()),

  disconnect: (): void => {
    localRedis?.disconnect();
  },

  flushdb: async (): Promise<string> => (upstashRedis ? upstashRedis.flushdb() : localRedis!.flushdb()),
};

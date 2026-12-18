import { config } from './config';
import { redis } from './redis';

/**
 * Versioned cache. Every cached value lives under "<namespace>:<version>:<suffix>".
 * Bumping the namespace version invalidates all of its keys at once, without scanning Redis.
 */
export async function cachedVersioned<T>(
  namespace: string,
  suffix: string,
  ttlSec: number,
  load: () => Promise<T>,
): Promise<T> {
  if (!config.cacheEnabled) return load();
  let key: string | null = null;
  try {
    const version = (await redis.get(`ver:${namespace}`)) ?? '0';
    key = `cache:${namespace}:${version}:${suffix}`;
    const hit = await redis.get(key);
    if (hit) return JSON.parse(hit) as T;
  } catch {
    key = null; // Redis unavailable: fall through to the database
  }
  const value = await load();
  if (key) await redis.set(key, JSON.stringify(value), 'EX', ttlSec).catch(() => undefined);
  return value;
}

export async function bumpVersion(namespace: string): Promise<void> {
  await redis.incr(`ver:${namespace}`).catch(() => undefined);
}

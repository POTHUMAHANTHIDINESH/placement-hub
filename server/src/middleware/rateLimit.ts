import type { NextFunction, Request, Response } from 'express';
import { Ratelimit } from '@upstash/ratelimit';
import { HttpError } from '../errors';
import { upstashRedis } from '../lib/redis';
import { redis } from '../redis';

// INCR and EXPIRE run as one atomic Lua script, so a crash can never leave a counter without a TTL.
const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('TTL', KEYS[1])}
`;

interface Options {
  name: string;
  limit: number;
  windowSec: number;
  key?: (req: Request) => string;
}

/** Fixed-window rate limiter backed by Redis. Fails open if Redis is down. */
export function rateLimit({ name, limit, windowSec, key }: Options) {
  const upstashLimiter = upstashRedis
    ? new Ratelimit({
        redis: upstashRedis,
        limiter: Ratelimit.fixedWindow(limit, `${windowSec} s`),
        prefix: `rl:${name}`,
        analytics: false,
      })
    : null;

  return async (req: Request, res: Response, next: NextFunction) => {
    const id = key ? key(req) : req.ip ?? 'unknown';
    try {
      if (upstashLimiter) {
        const result = await upstashLimiter.limit(id);
        res.setHeader('X-RateLimit-Limit', String(result.limit));
        res.setHeader('X-RateLimit-Remaining', String(result.remaining));
        if (!result.success) {
          res.setHeader('Retry-After', String(Math.max(Math.ceil((result.reset - Date.now()) / 1000), 1)));
          return next(new HttpError(429, 'Too many requests. Wait a moment and try again.'));
        }
        return next();
      }

      const [count, ttl] = (await redis.eval(SCRIPT, 1, `rl:${name}:${id}`, windowSec)) as [number, number];
      res.setHeader('X-RateLimit-Limit', String(limit));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(limit - count, 0)));
      if (count > limit) {
        res.setHeader('Retry-After', String(Math.max(ttl, 1)));
        return next(new HttpError(429, 'Too many requests. Wait a moment and try again.'));
      }
    } catch {
      /* fail open */
    }
    next();
  };
}

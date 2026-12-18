import Redis from 'ioredis';
import { config } from './config';

export const redis = new Redis(config.redisUrl, { maxRetriesPerRequest: 1, enableOfflineQueue: false });
// Redis is an optimisation, not a dependency: log and carry on if it is down.
redis.on('error', (err) => {
  if (!config.isTest) console.error('[redis]', err.message);
});

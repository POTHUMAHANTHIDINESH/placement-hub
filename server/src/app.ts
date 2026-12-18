import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import path from 'path';
import helmet from 'helmet';
import { ZodError } from 'zod';
import { cachedVersioned } from './cache';
import { config } from './config';
import { pool, query } from './db';
import { HttpError, ah } from './errors';
import { rateLimit } from './middleware/rateLimit';
import { redis } from './redis';
import { authRouter } from './routes/auth';
import { experiencesRouter } from './routes/experiences';
import { interviewsRouter } from './routes/interviews';
import { trackerRouter } from './routes/tracker';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // we run behind nginx / a platform proxy
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: '100kb' }));

  if (!config.isTest) {
    app.use((req, res, next) => {
      const start = process.hrtime.bigint();
      res.on('finish', () => {
        const ms = Number(process.hrtime.bigint() - start) / 1e6;
        console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)}ms`);
      });
      next();
    });
  }
  app.use('/api', rateLimit({ name: 'global', limit: config.globalLimitPerMin, windowSec: 60 }));

  app.get(
    '/api/health',
    ah(async (_req, res) => {
      const [db, cache] = await Promise.allSettled([pool.query('SELECT 1'), redis.ping()]);
      const ok = db.status === 'fulfilled';
      res.status(ok ? 200 : 503).json({ status: ok ? 'ok' : 'down', db: db.status === 'fulfilled', redis: cache.status === 'fulfilled' });
    }),
  );

  // Public numbers for the landing page. Cached for a minute.
  app.get(
    '/api/stats',
    ah(async (_req, res) => {
      res.json(
        await cachedVersioned('stats', 'all', 60, async () => {
          const { rows } = await query(`SELECT
            (SELECT count(*)::int FROM users) AS students,
            (SELECT count(*)::int FROM solved_problems) AS "problemsSolved",
            (SELECT count(*)::int FROM bookings WHERE status = 'booked') AS "mockInterviews",
            (SELECT count(*)::int FROM experiences) AS experiences`);
          return rows[0];
        }),
      );
    }),
  );

  app.use('/api/auth', authRouter);
  app.use('/api/tracker', trackerRouter);
  app.use('/api/interviews', interviewsRouter);
  app.use('/api/experiences', experiencesRouter);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'Not found')));

  if (config.isProd) {
    const webRoot = path.resolve(__dirname, '../public');
    app.use(express.static(webRoot));
    app.get('*', (_req, res, next) => {
      res.sendFile(path.join(webRoot, 'index.html'), (err) => {
        if (err) next(err);
      });
    });
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details });
    if (err instanceof ZodError) {
      const first = err.issues[0];
      return res.status(400).json({ error: first ? `${first.path.join('.') || 'input'}: ${first.message}` : 'Invalid input' });
    }
    if ((err as { type?: string })?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on our side' });
  });
  return app;
}

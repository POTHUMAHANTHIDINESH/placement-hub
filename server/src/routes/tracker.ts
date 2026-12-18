import { Router } from 'express';
import { z } from 'zod';
import { bumpVersion, cachedVersioned } from '../cache';
import { query } from '../db';
import { ah, HttpError, isPgError } from '../errors';
import { requireAuth, uid } from '../middleware/auth';
import { broadcast } from '../realtime';
import { computeStreaks } from '../streak';

export const trackerRouter = Router();
export const TOPICS = [
  'Arrays', 'Strings', 'Linked List', 'Stacks & Queues', 'Trees', 'Graphs', 'Dynamic Programming',
  'Greedy', 'Binary Search', 'Recursion & Backtracking', 'Heaps', 'Math', 'Bit Manipulation', 'Other',
] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD');
const problemSchema = z.object({
  title: z.string().trim().min(2).max(200),
  topic: z.enum(TOPICS),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  link: z.string().trim().url().max(500).optional().or(z.literal('').transform(() => undefined)),
  solvedOn: isoDate.optional(),
});

const utcToday = () => new Date().toISOString().slice(0, 10);

trackerRouter.use(requireAuth);

trackerRouter.post(
  '/problems',
  ah(async (req, res) => {
    const input = problemSchema.parse(req.body);
    const solvedOn = input.solvedOn ?? utcToday();
    // Allow one day of slack for users ahead of UTC (e.g. IST); reject anything further in the future.
    if (Date.parse(solvedOn) > Date.now() + 2 * 86_400_000) throw new HttpError(400, 'Solved date cannot be in the future');
    try {
      const { rows } = await query(
        `INSERT INTO solved_problems (user_id, title, topic, difficulty, link, solved_on)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, title, topic, difficulty, link, to_char(solved_on, 'YYYY-MM-DD') AS "solvedOn"`,
        [uid(req), input.title, input.topic, input.difficulty, input.link ?? null, solvedOn],
      );
      await bumpVersion('leaderboard');
      await bumpVersion('stats');
      broadcast('leaderboard:updated');
      res.status(201).json(rows[0]);
    } catch (err) {
      if (isPgError(err, '23505')) throw new HttpError(409, 'You already logged this problem');
      throw err;
    }
  }),
);

trackerRouter.get(
  '/problems',
  ah(async (req, res) => {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 50);
    const [items, total] = await Promise.all([
      query(
        `SELECT id, title, topic, difficulty, link, to_char(solved_on, 'YYYY-MM-DD') AS "solvedOn"
           FROM solved_problems WHERE user_id = $1
          ORDER BY solved_on DESC, id DESC LIMIT $2 OFFSET $3`,
        [uid(req), limit, (page - 1) * limit],
      ),
      query('SELECT count(*)::int AS n FROM solved_problems WHERE user_id = $1', [uid(req)]),
    ]);
    res.json({ items: items.rows, total: total.rows[0].n, page, pages: Math.max(Math.ceil(total.rows[0].n / limit), 1) });
  }),
);

trackerRouter.delete(
  '/problems/:id',
  ah(async (req, res) => {
    const { rowCount } = await query('DELETE FROM solved_problems WHERE id = $1 AND user_id = $2', [
      Number(req.params.id),
      uid(req),
    ]);
    if (!rowCount) throw new HttpError(404, 'Problem not found');
    await bumpVersion('leaderboard');
    await bumpVersion('stats');
    broadcast('leaderboard:updated');
    res.status(204).end();
  }),
);

trackerRouter.get(
  '/summary',
  ah(async (req, res) => {
    const today = isoDate.catch(utcToday()).parse(req.query.today);
    const userId = uid(req);
    const [totals, topics, days, activity] = await Promise.all([
      query(
        `SELECT difficulty, count(*)::int AS n FROM solved_problems WHERE user_id = $1 GROUP BY difficulty`,
        [userId],
      ),
      query(
        `SELECT topic, count(*)::int AS count FROM solved_problems WHERE user_id = $1
          GROUP BY topic ORDER BY count DESC, topic`,
        [userId],
      ),
      query(`SELECT DISTINCT to_char(solved_on, 'YYYY-MM-DD') AS d FROM solved_problems WHERE user_id = $1`, [userId]),
      query(
        `SELECT to_char(solved_on, 'YYYY-MM-DD') AS date, count(*)::int AS count
           FROM solved_problems WHERE user_id = $1 AND solved_on > $2::date - 84
          GROUP BY solved_on ORDER BY solved_on`,
        [userId, today],
      ),
    ]);
    const byDifficulty = { easy: 0, medium: 0, hard: 0 } as Record<string, number>;
    for (const r of totals.rows) byDifficulty[r.difficulty] = r.n;
    res.json({
      total: byDifficulty.easy + byDifficulty.medium + byDifficulty.hard,
      byDifficulty,
      byTopic: topics.rows,
      streak: computeStreaks(days.rows.map((r) => r.d), today),
      activity: activity.rows,
    });
  }),
);

// Leaderboard: easy = 1 point, medium = 2, hard = 3. Cached for 30s and invalidated on every new log.
trackerRouter.get(
  '/leaderboard',
  ah(async (req, res) => {
    const period = req.query.period === 'week' ? 'week' : 'all';
    const rows = await cachedVersioned('leaderboard', period, 30, async () => {
      const { rows } = await query(
        `SELECT u.id AS "userId", u.name, count(*)::int AS solved,
                sum(CASE p.difficulty WHEN 'easy' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END)::int AS score
           FROM solved_problems p JOIN users u ON u.id = p.user_id
          WHERE ($1 = 'all' OR p.solved_on >= current_date - 6)
          GROUP BY u.id, u.name
          ORDER BY score DESC, solved DESC, u.name
          LIMIT 50`,
        [period],
      );
      return rows.map((r, i) => ({ rank: i + 1, ...r }));
    });
    res.json({ period, rows });
  }),
);

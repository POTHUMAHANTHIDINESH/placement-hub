import { Router } from 'express';
import { z } from 'zod';
import { bumpVersion, cachedVersioned } from '../cache';
import { query } from '../db';
import { ah, HttpError } from '../errors';
import { requireAuth, uid } from '../middleware/auth';

export const experiencesRouter = Router();
experiencesRouter.use(requireAuth);

const createSchema = z.object({
  company: z.string().trim().min(2).max(80),
  role: z.string().trim().min(2).max(80),
  year: z.number().int().min(2015).max(new Date().getFullYear() + 1),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  outcome: z.enum(['selected', 'rejected', 'waiting']),
  title: z.string().trim().min(5).max(140),
  body: z.string().trim().min(50, 'Write at least 50 characters so it helps others').max(6000),
});

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  company: z.string().trim().max(80).optional(),
  outcome: z.enum(['selected', 'rejected', 'waiting']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(20).default(10),
});

experiencesRouter.post(
  '/',
  ah(async (req, res) => {
    const e = createSchema.parse(req.body);
    const { rows } = await query(
      `INSERT INTO experiences (user_id, company, role, year, difficulty, outcome, title, body)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [uid(req), e.company, e.role, e.year, e.difficulty, e.outcome, e.title, e.body],
    );
    await bumpVersion('experiences');
    await bumpVersion('stats');
    res.status(201).json({ id: rows[0].id });
  }),
);

// Full-text search (Postgres GIN index) + filters + pagination. Cached per query for 60s.
experiencesRouter.get(
  '/',
  ah(async (req, res) => {
    const f = listSchema.parse(req.query);
    const suffix = JSON.stringify([f.q, f.company?.toLowerCase(), f.outcome, f.page, f.limit]);
    const result = await cachedVersioned('experiences', suffix, 60, async () => {
      const params: unknown[] = [];
      const where: string[] = [];
      let order = 'e.created_at DESC';
      if (f.q) {
        params.push(f.q);
        where.push(`e.search @@ websearch_to_tsquery('english', $1)`);
        order = `ts_rank(e.search, websearch_to_tsquery('english', $1)) DESC, e.created_at DESC`;
      }
      if (f.company) {
        params.push(f.company.toLowerCase());
        where.push(`lower(e.company) = $${params.length}`);
      }
      if (f.outcome) {
        params.push(f.outcome);
        where.push(`e.outcome = $${params.length}`);
      }
      const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const [items, total] = await Promise.all([
        query(
          `SELECT e.id, e.company, e.role, e.year, e.difficulty, e.outcome, e.title, e.body,
                  e.created_at AS "createdAt", e.user_id AS "authorId", u.name AS "authorName"
             FROM experiences e JOIN users u ON u.id = e.user_id
             ${clause} ORDER BY ${order} LIMIT ${f.limit} OFFSET ${(f.page - 1) * f.limit}`,
          params,
        ),
        query(`SELECT count(*)::int AS n FROM experiences e ${clause}`, params),
      ]);
      const n = total.rows[0].n;
      return { items: items.rows, total: n, page: f.page, pages: Math.max(Math.ceil(n / f.limit), 1) };
    });
    res.json(result);
  }),
);

experiencesRouter.delete(
  '/:id',
  ah(async (req, res) => {
    const { rowCount } = await query(
      `DELETE FROM experiences WHERE id = $1 AND (user_id = $2 OR $3 = 'admin')`,
      [Number(req.params.id), uid(req), req.user!.role],
    );
    if (!rowCount) throw new HttpError(404, 'Experience not found');
    await bumpVersion('experiences');
    await bumpVersion('stats');
    res.status(204).end();
  }),
);

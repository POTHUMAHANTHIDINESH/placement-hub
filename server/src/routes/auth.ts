import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config';
import { query } from '../db';
import { ah, HttpError, isPgError } from '../errors';
import { requireAuth, signToken, uid } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';

export const authRouter = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2).max(60),
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

const publicUser = (u: { id: number; name: string; email: string; role: string }) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
});

authRouter.post(
  '/register',
  rateLimit({ name: 'register', limit: config.registerLimitPerHour, windowSec: 3600 }),
  ah(async (req, res) => {
    const { name, email, password } = registerSchema.parse(req.body);
    if (config.allowedEmailDomain && !email.endsWith(`@${config.allowedEmailDomain}`)) {
      throw new HttpError(400, `Use your @${config.allowedEmailDomain} email address`);
    }
    const hash = await bcrypt.hash(password, config.bcryptRounds);
    try {
      const { rows } = await query(
        'INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id, name, email, role',
        [name, email, hash],
      );
      res.status(201).json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
    } catch (err) {
      if (isPgError(err, '23505')) throw new HttpError(409, 'An account with this email already exists');
      throw err;
    }
  }),
);

authRouter.post(
  '/login',
  // Limit per IP + email so one attacker cannot hammer one account, and one account is not locked by everyone.
  rateLimit({
    name: 'login',
    limit: 10,
    windowSec: 60,
    key: (req) => `${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`,
  }),
  ah(async (req, res) => {
    const { email, password } = loginSchema.parse(req.body);
    const { rows } = await query('SELECT * FROM users WHERE lower(email) = $1', [email]);
    const ok = rows[0] && (await bcrypt.compare(password, rows[0].password_hash));
    if (!ok) throw new HttpError(401, 'Incorrect email or password');
    res.json({ token: signToken(rows[0]), user: publicUser(rows[0]) });
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  ah(async (req, res) => {
    const { rows } = await query('SELECT id, name, email, role FROM users WHERE id = $1', [uid(req)]);
    if (!rows[0]) throw new HttpError(401, 'Please sign in to continue');
    res.json({ user: publicUser(rows[0]) });
  }),
);

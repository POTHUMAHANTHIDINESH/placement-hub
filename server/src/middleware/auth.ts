import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { HttpError } from '../errors';

export interface AuthUser {
  id: number;
  role: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const signToken = (user: AuthUser): string =>
  jwt.sign({ id: user.id, role: user.role }, config.jwtSecret, { expiresIn: '7d' });

export function verifyToken(token: string): AuthUser {
  const payload = jwt.verify(token, config.jwtSecret) as AuthUser;
  return { id: payload.id, role: payload.role };
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    req.user = verifyToken(token);
    next();
  } catch {
    next(new HttpError(401, 'Please sign in to continue'));
  }
}

export const uid = (req: Request): number => req.user!.id;

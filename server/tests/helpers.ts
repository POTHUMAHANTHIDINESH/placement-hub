import request from 'supertest';
import type { Express } from 'express';
import { migrate, pool } from '../src/db';
import { redis } from '../src/redis';

export async function resetDb() {
  await migrate();
  await pool.query('TRUNCATE users, solved_problems, slots, bookings, experiences RESTART IDENTITY CASCADE');
  await redis.flushdb();
}

export interface TestUser {
  id: number;
  token: string;
  auth: { Authorization: string };
}

export async function makeUser(app: Express, name: string): Promise<TestUser> {
  const email = `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`;
  const res = await request(app).post('/api/auth/register').send({ name, email, password: 'password123' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.user.id, token: res.body.token, auth: { Authorization: `Bearer ${res.body.token}` } };
}

export const inHours = (h: number) => new Date(Date.now() + h * 3_600_000).toISOString();

export async function closeAll() {
  await pool.end();
  redis.disconnect();
}

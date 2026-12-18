import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { config } from '../src/config';
import { closeAll, resetDb } from './helpers';

const app = createApp();
beforeAll(resetDb);
afterAll(closeAll);

describe('auth', () => {
  const body = { name: 'Asha Rao', email: 'asha@example.com', password: 'password123' };

  it('registers, then logs in with the same credentials', async () => {
    const reg = await request(app).post('/api/auth/register').send(body);
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.email).toBe('asha@example.com');
    expect(reg.body.user.password_hash).toBeUndefined();

    const login = await request(app).post('/api/auth/login').send({ email: 'ASHA@example.com', password: 'password123' });
    expect(login.status).toBe(200);
  });

  it('rejects a duplicate email with 409', async () => {
    const res = await request(app).post('/api/auth/register').send(body);
    expect(res.status).toBe(409);
  });

  it('rejects a wrong password with 401 and a short password with 400', async () => {
    expect((await request(app).post('/api/auth/login').send({ email: body.email, password: 'nope' })).status).toBe(401);
    expect((await request(app).post('/api/auth/register').send({ ...body, email: 'b@example.com', password: 'short' })).status).toBe(400);
  });

  it('protects /me and accepts a valid token', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    const login = await request(app).post('/api/auth/login').send({ email: body.email, password: body.password });
    const me = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${login.body.token}`);
    expect(me.status).toBe(200);
    expect(me.body.user.name).toBe('Asha Rao');
  });

  it('only accepts the configured college email domain', async () => {
    config.allowedEmailDomain = 'college.edu';
    try {
      const bad = await request(app).post('/api/auth/register').send({ ...body, email: 'x@gmail.com' });
      expect(bad.status).toBe(400);
      const good = await request(app).post('/api/auth/register').send({ ...body, email: 'x@college.edu' });
      expect(good.status).toBe(201);
    } finally {
      config.allowedEmailDomain = '';
    }
  });

  it('rate-limits repeated login attempts for one account', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) {
      const r = await request(app).post('/api/auth/login').send({ email: 'victim@example.com', password: 'wrong-pass' });
      statuses.push(r.status);
    }
    expect(statuses.filter((s) => s === 401)).toHaveLength(10);
    expect(statuses.filter((s) => s === 429)).toHaveLength(2);
  });
});

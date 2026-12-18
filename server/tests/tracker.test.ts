import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { redis } from '../src/redis';
import { computeStreaks } from '../src/streak';
import { closeAll, makeUser, resetDb } from './helpers';

const app = createApp();
beforeAll(resetDb);
afterAll(closeAll);

describe('computeStreaks', () => {
  it('counts consecutive days ending today', () => {
    expect(computeStreaks(['2026-03-08', '2026-03-09', '2026-03-10'], '2026-03-10')).toEqual({ current: 3, longest: 3 });
  });
  it('keeps the streak alive if the last solve was yesterday', () => {
    expect(computeStreaks(['2026-03-08', '2026-03-09'], '2026-03-10').current).toBe(2);
  });
  it('resets the current streak after a gap but remembers the longest', () => {
    expect(computeStreaks(['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-09'], '2026-03-10')).toEqual({ current: 1, longest: 3 });
  });
  it('handles no data and month boundaries', () => {
    expect(computeStreaks([], '2026-03-10')).toEqual({ current: 0, longest: 0 });
    expect(computeStreaks(['2026-02-28', '2026-03-01'], '2026-03-01').current).toBe(2);
  });
});

describe('DSA tracker and leaderboard', () => {
  const log = (u: { auth: object }, title: string, difficulty: string, extra: object = {}) =>
    request(app).post('/api/tracker/problems').set(u.auth as Record<string, string>).send({ title, topic: 'Arrays', difficulty, ...extra });

  it('logs problems, rejects duplicates, and summarises progress', async () => {
    const u = await makeUser(app, 'Tracker One');
    expect((await log(u, 'Two Sum', 'easy', { solvedOn: '2026-03-09' })).status).toBe(201);
    expect((await log(u, 'Two Sum', 'easy')).status).toBe(409);
    expect((await log(u, 'LRU Cache', 'hard', { solvedOn: '2026-03-10' })).status).toBe(201);
    expect((await log(u, 'Bad', 'impossible')).status).toBe(400);

    const s = await request(app).get('/api/tracker/summary?today=2026-03-10').set(u.auth);
    expect(s.body.total).toBe(2);
    expect(s.body.byDifficulty).toEqual({ easy: 1, medium: 0, hard: 1 });
    expect(s.body.streak).toEqual({ current: 2, longest: 2 });
  });

  it('ranks by points (easy 1, medium 2, hard 3) and refreshes the cache right after a new log', async () => {
    const a = await makeUser(app, 'Ranker A');
    const b = await makeUser(app, 'Ranker B');
    await log(a, 'P1', 'hard'); // 3 points
    await log(b, 'P2', 'easy'); // 1 point
    await log(b, 'P3', 'easy'); // 2 points

    const first = await request(app).get('/api/tracker/leaderboard').set(a.auth);
    const names = first.body.rows.map((r: { name: string }) => r.name);
    expect(names.indexOf('Ranker A')).toBeLessThan(names.indexOf('Ranker B'));

    // the response is now cached in Redis
    const keys = await redis.keys('cache:leaderboard:*');
    expect(keys.length).toBeGreaterThan(0);

    await log(b, 'P4', 'medium'); // B now has 4 points and must overtake A immediately
    const second = await request(app).get('/api/tracker/leaderboard').set(a.auth);
    const after = second.body.rows.map((r: { name: string }) => r.name);
    expect(after.indexOf('Ranker B')).toBeLessThan(after.indexOf('Ranker A'));
  });

  it('only lets you delete your own problems', async () => {
    const a = await makeUser(app, 'Owner');
    const b = await makeUser(app, 'Intruder');
    const id = (await log(a, 'Mine', 'easy')).body.id;
    expect((await request(app).delete(`/api/tracker/problems/${id}`).set(b.auth)).status).toBe(404);
    expect((await request(app).delete(`/api/tracker/problems/${id}`).set(a.auth)).status).toBe(204);
  });
});

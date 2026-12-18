import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { closeAll, makeUser, resetDb } from './helpers';

const app = createApp();
beforeAll(resetDb);
afterAll(closeAll);

const sample = (over: object = {}) => ({
  company: 'Acme Systems',
  role: 'SDE Intern',
  year: 2025,
  difficulty: 'medium',
  outcome: 'selected',
  title: 'Two coding rounds and one HR round',
  body: 'The online test had two graph problems and one SQL query. The technical round focused on DBMS joins, indexing and a sliding window problem.',
  ...over,
});

describe('interview experiences', () => {
  it('creates, searches (full text), filters and paginates', async () => {
    const u = await makeUser(app, 'Writer');
    await request(app).post('/api/experiences').set(u.auth).send(sample()).expect(201);
    await request(app).post('/api/experiences').set(u.auth)
      .send(sample({ company: 'Globex', outcome: 'rejected', title: 'Heavy on operating systems', body: 'They asked about deadlocks, paging and process scheduling for forty minutes, then one easy array problem at the end.' }))
      .expect(201);

    const all = await request(app).get('/api/experiences').set(u.auth);
    expect(all.body.total).toBe(2);

    const search = await request(app).get('/api/experiences?q=deadlocks').set(u.auth);
    expect(search.body.items).toHaveLength(1);
    expect(search.body.items[0].company).toBe('Globex');

    const byCompany = await request(app).get('/api/experiences?company=acme systems').set(u.auth);
    expect(byCompany.body.items).toHaveLength(1);

    const byOutcome = await request(app).get('/api/experiences?outcome=rejected').set(u.auth);
    expect(byOutcome.body.items[0].company).toBe('Globex');

    const paged = await request(app).get('/api/experiences?limit=1&page=2').set(u.auth);
    expect(paged.body.pages).toBe(2);
    expect(paged.body.items).toHaveLength(1);
  });

  it('shows a new post immediately even though lists are cached', async () => {
    const u = await makeUser(app, 'Cache Writer');
    const before = await request(app).get('/api/experiences').set(u.auth);
    await request(app).get('/api/experiences').set(u.auth); // second call is a cache hit
    await request(app).post('/api/experiences').set(u.auth).send(sample({ title: 'Brand new write-up here' })).expect(201);
    const after = await request(app).get('/api/experiences').set(u.auth);
    expect(after.body.total).toBe(before.body.total + 1);
  });

  it('validates input and restricts deletion to the author', async () => {
    const a = await makeUser(app, 'Author');
    const b = await makeUser(app, 'Other');
    expect((await request(app).post('/api/experiences').set(a.auth).send(sample({ body: 'too short' }))).status).toBe(400);
    const id = (await request(app).post('/api/experiences').set(a.auth).send(sample({ title: 'Delete me please' }))).body.id;
    expect((await request(app).delete(`/api/experiences/${id}`).set(b.auth)).status).toBe(404);
    expect((await request(app).delete(`/api/experiences/${id}`).set(a.auth)).status).toBe(204);
  });

  it('requires sign-in', async () => {
    expect((await request(app).get('/api/experiences')).status).toBe(401);
  });
});

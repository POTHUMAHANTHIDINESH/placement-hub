import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { query } from '../src/db';
import { closeAll, inHours, makeUser, resetDb, TestUser } from './helpers';

const app = createApp();
beforeAll(resetDb);
afterAll(closeAll);

const offer = (host: TestUser, startsAt: string, durationMin = 30, topic = 'DSA') =>
  request(app).post('/api/interviews/slots').set(host.auth).send({ startsAt, durationMin, topic });
const book = (student: TestUser, slotId: number) =>
  request(app).post(`/api/interviews/slots/${slotId}/book`).set(student.auth);

describe('mock interview booking', () => {
  it('lets exactly one of 50 simultaneous students book the same slot', async () => {
    const host = await makeUser(app, 'Host One');
    const students = await Promise.all(Array.from({ length: 50 }, (_, i) => makeUser(app, `Student ${i}`)));
    const slot = (await offer(host, inHours(24))).body;

    const results = await Promise.all(students.map((s) => book(s, slot.id)));
    const codes = results.map((r) => r.status);

    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(49);
    const active = await query(`SELECT count(*)::int AS n FROM bookings WHERE slot_id = $1 AND status = 'booked'`, [slot.id]);
    expect(active.rows[0].n).toBe(1);
  });

  it('stops one student holding two overlapping bookings, even when requested at the same instant', async () => {
    const hostA = await makeUser(app, 'Host A');
    const hostB = await makeUser(app, 'Host B');
    const student = await makeUser(app, 'Busy Student');
    const start = inHours(48);
    const a = (await offer(hostA, start, 60)).body;
    const b = (await offer(hostB, start, 60)).body; // same time, different host

    const results = await Promise.all([book(student, a.id), book(student, b.id)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('lets a student book two slots that do not overlap', async () => {
    const host = await makeUser(app, 'Host C');
    const student = await makeUser(app, 'Planner');
    const first = (await offer(host, inHours(72), 30)).body;
    const second = (await offer(host, inHours(73), 30)).body;
    expect((await book(student, first.id)).status).toBe(201);
    expect((await book(student, second.id)).status).toBe(201);
  });

  it('rejects overlapping slots from the same host (database exclusion constraint)', async () => {
    const host = await makeUser(app, 'Host D');
    expect((await offer(host, inHours(96), 60)).status).toBe(201);
    const clash = await offer(host, new Date(Date.now() + 96.5 * 3_600_000).toISOString(), 30);
    expect(clash.status).toBe(409);
  });

  it('applies the business rules: own slot, past start, unknown slot', async () => {
    const host = await makeUser(app, 'Host E');
    const slot = (await offer(host, inHours(30))).body;
    expect((await book(host, slot.id)).status).toBe(400);
    expect((await book(host, 999999)).status).toBe(404);
    expect((await offer(host, new Date(Date.now() - 3_600_000).toISOString())).status).toBe(400);
  });

  it('frees the slot when a booking is cancelled, so someone else can take it', async () => {
    const host = await makeUser(app, 'Host F');
    const s1 = await makeUser(app, 'First Student');
    const s2 = await makeUser(app, 'Second Student');
    const slot = (await offer(host, inHours(120))).body;

    const booking = (await book(s1, slot.id)).body;
    expect((await book(s2, slot.id)).status).toBe(409);

    // a stranger cannot cancel it; the student can
    expect((await request(app).delete(`/api/interviews/bookings/${booking.id}`).set(s2.auth)).status).toBe(404);
    expect((await request(app).delete(`/api/interviews/bookings/${booking.id}`).set(s1.auth)).status).toBe(204);

    expect((await book(s2, slot.id)).status).toBe(201);
  });

  it('shows the right state on the board and in my schedule', async () => {
    const host = await makeUser(app, 'Host G');
    const student = await makeUser(app, 'Viewer');
    const slot = (await offer(host, inHours(150))).body;
    await book(student, slot.id);

    const board = await request(app).get('/api/interviews/slots').set(student.auth);
    const row = board.body.slots.find((s: { id: number }) => s.id === slot.id);
    expect(row.booked).toBe(true);
    expect(row.bookedByMe).toBe(true);

    const mine = await request(app).get('/api/interviews/schedule').set(student.auth);
    expect(mine.body.booked).toHaveLength(1);
    const hosting = await request(app).get('/api/interviews/schedule').set(host.auth);
    expect(hosting.body.hosting[0].studentName).toBe('Viewer');

    // host cannot delete a slot that is booked
    expect((await request(app).delete(`/api/interviews/slots/${slot.id}`).set(host.auth)).status).toBe(409);
  });
});

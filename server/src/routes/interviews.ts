import { Router } from 'express';
import { z } from 'zod';
import { pool, query, withTx } from '../db';
import { ah, HttpError, isPgError } from '../errors';
import { requireAuth, uid } from '../middleware/auth';
import { rateLimit } from '../middleware/rateLimit';
import { broadcast } from '../realtime';

export const interviewsRouter = Router();
interviewsRouter.use(requireAuth);

const slotSchema = z.object({
  startsAt: z.string().datetime({ offset: true }),
  durationMin: z.union([z.literal(30), z.literal(45), z.literal(60)]),
  topic: z.string().trim().min(2).max(80),
});

const changed = (slotId?: number) => broadcast('slots:changed', { slotId });

// Offer a slot ---------------------------------------------------------------
interviewsRouter.post(
  '/slots',
  ah(async (req, res) => {
    const { startsAt, durationMin, topic } = slotSchema.parse(req.body);
    const start = new Date(startsAt);
    if (start.getTime() < Date.now() + 5 * 60_000) throw new HttpError(400, 'Start time must be at least 5 minutes from now');
    if (start.getTime() > Date.now() + 60 * 86_400_000) throw new HttpError(400, 'Slots can be offered up to 60 days ahead');
    try {
      const { rows } = await query(
        `INSERT INTO slots (host_id, starts_at, ends_at, topic)
         VALUES ($1, $2::timestamptz, $2::timestamptz + make_interval(mins => $3), $4)
         RETURNING id, host_id AS "hostId", starts_at AS "startsAt", ends_at AS "endsAt", topic`,
        [uid(req), startsAt, durationMin, topic],
      );
      changed(rows[0].id);
      res.status(201).json(rows[0]);
    } catch (err) {
      if (isPgError(err, '23P01')) throw new HttpError(409, 'You already offer a slot that overlaps this time');
      throw err;
    }
  }),
);

// Browse upcoming slots (taken ones included so the board shows what is gone) ---
interviewsRouter.get(
  '/slots',
  ah(async (req, res) => {
    const { rows } = await query(
      `SELECT s.id, s.topic, s.starts_at AS "startsAt", s.ends_at AS "endsAt",
              s.host_id AS "hostId", u.name AS "hostName",
              EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'booked') AS booked,
              EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'booked' AND b.student_id = $1) AS "bookedByMe"
         FROM slots s JOIN users u ON u.id = s.host_id
        WHERE s.ends_at > now()
        ORDER BY s.starts_at LIMIT 100`,
      [uid(req)],
    );
    res.json({ slots: rows });
  }),
);

// Book a slot. The important endpoint: correct under concurrent requests. ------
interviewsRouter.post(
  '/slots/:id/book',
  rateLimit({ name: 'book', limit: 20, windowSec: 60, key: (req) => String(req.user?.id ?? req.ip) }),
  ah(async (req, res) => {
    const slotId = Number(req.params.id);
    const studentId = uid(req);
    if (!Number.isInteger(slotId)) throw new HttpError(400, 'Invalid slot');

    const booking = await withTx(async (db) => {
      // Lock the slot row: concurrent requests for the same slot queue up here, one at a time.
      const slot = (await db.query('SELECT * FROM slots WHERE id = $1 FOR UPDATE', [slotId])).rows[0];
      if (!slot) throw new HttpError(404, 'Slot not found');
      if (slot.host_id === studentId) throw new HttpError(400, 'You cannot book your own slot');
      if (new Date(slot.starts_at).getTime() <= Date.now()) throw new HttpError(400, 'This slot has already started');

      const taken = await db.query(`SELECT 1 FROM bookings WHERE slot_id = $1 AND status = 'booked'`, [slotId]);
      if (taken.rowCount) throw new HttpError(409, 'Someone else just booked this slot');

      try {
        const { rows } = await db.query(
          `INSERT INTO bookings (slot_id, student_id, during)
           VALUES ($1, $2, tstzrange($3, $4)) RETURNING id, slot_id AS "slotId", status`,
          [slotId, studentId, slot.starts_at, slot.ends_at],
        );
        return rows[0];
      } catch (err) {
        // Backstops: the database itself refuses a double booking or an overlap for this student.
        if (isPgError(err, '23P01')) throw new HttpError(409, 'You already have a booking at this time');
        if (isPgError(err, '23505')) throw new HttpError(409, 'Someone else just booked this slot');
        if (isPgError(err, '40P01')) throw new HttpError(409, 'You already have a booking at this time');
        throw err;
      }
    });
    changed(slotId);
    res.status(201).json(booking);
  }),
);

// Cancel a booking (the student or the host can do it) ------------------------
interviewsRouter.delete(
  '/bookings/:id',
  ah(async (req, res) => {
    const { rows } = await query(
      `UPDATE bookings b SET status = 'cancelled', cancelled_at = now()
         FROM slots s
        WHERE b.id = $1 AND b.status = 'booked' AND s.id = b.slot_id
          AND (b.student_id = $2 OR s.host_id = $2)
        RETURNING b.slot_id AS "slotId"`,
      [Number(req.params.id), uid(req)],
    );
    if (!rows[0]) throw new HttpError(404, 'Booking not found');
    changed(rows[0].slotId);
    res.status(204).end();
  }),
);

// Remove a slot you offered (only if nobody has it booked) --------------------
interviewsRouter.delete(
  '/slots/:id',
  ah(async (req, res) => {
    const slotId = Number(req.params.id);
    await withTx(async (db) => {
      const slot = (await db.query('SELECT host_id FROM slots WHERE id = $1 FOR UPDATE', [slotId])).rows[0];
      if (!slot || slot.host_id !== uid(req)) throw new HttpError(404, 'Slot not found');
      const active = await db.query(`SELECT 1 FROM bookings WHERE slot_id = $1 AND status = 'booked'`, [slotId]);
      if (active.rowCount) throw new HttpError(409, 'Cancel the booking first');
      await db.query('DELETE FROM slots WHERE id = $1', [slotId]);
    });
    changed(slotId);
    res.status(204).end();
  }),
);

// My schedule: what I host and what I booked ----------------------------------
interviewsRouter.get(
  '/schedule',
  ah(async (req, res) => {
    const me = uid(req);
    const [hosting, booked] = await Promise.all([
      pool.query(
        `SELECT s.id, s.topic, s.starts_at AS "startsAt", s.ends_at AS "endsAt",
                b.id AS "bookingId", u.name AS "studentName"
           FROM slots s
           LEFT JOIN bookings b ON b.slot_id = s.id AND b.status = 'booked'
           LEFT JOIN users u ON u.id = b.student_id
          WHERE s.host_id = $1 AND s.ends_at > now() ORDER BY s.starts_at`,
        [me],
      ),
      pool.query(
        `SELECT b.id AS "bookingId", s.id AS "slotId", s.topic, s.starts_at AS "startsAt",
                s.ends_at AS "endsAt", u.name AS "hostName"
           FROM bookings b JOIN slots s ON s.id = b.slot_id JOIN users u ON u.id = s.host_id
          WHERE b.student_id = $1 AND b.status = 'booked' AND s.ends_at > now() ORDER BY s.starts_at`,
        [me],
      ),
    ]);
    res.json({ hosting: hosting.rows, booked: booked.rows });
  }),
);

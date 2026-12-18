import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api, Schedule, Slot } from '../api';
import { useAuth } from '../auth';
import { fmtDay, fmtRange, localISODate, toLocalInput } from '../format';
import { useLive } from '../live';
import { useToast } from '../toast';

export default function Interviews() {
  const { user } = useAuth();
  const toast = useToast();
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [schedule, setSchedule] = useState<Schedule>({ hosting: [], booked: [] });
  const [pending, setPending] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ startsAt: toLocalInput(new Date(Date.now() + 24 * 3_600_000)), durationMin: 45, topic: '' });

  const load = useCallback(() => {
    api<{ slots: Slot[] }>('/interviews/slots').then((r) => setSlots(r.slots));
    api<Schedule>('/interviews/schedule').then(setSchedule);
  }, []);
  useEffect(load, [load]);
  useLive('slots:changed', load); // another student booked or offered a slot

  const days = useMemo(() => {
    const groups = new Map<string, Slot[]>();
    for (const s of slots ?? []) {
      const key = localISODate(new Date(s.startsAt));
      groups.set(key, [...(groups.get(key) ?? []), s]);
    }
    return [...groups.entries()];
  }, [slots]);

  const act = async (slotId: number, fn: () => Promise<unknown>, ok: string) => {
    setPending(slotId);
    try {
      await fn();
      toast(ok);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setPending(null);
      load();
    }
  };

  const book = (id: number) => act(id, () => api(`/interviews/slots/${id}/book`, { method: 'POST' }), 'Slot booked');
  const cancelBooking = (slotId: number, bookingId: number) =>
    act(slotId, () => api(`/interviews/bookings/${bookingId}`, { method: 'DELETE' }), 'Booking cancelled');
  const removeSlot = (id: number) => act(id, () => api(`/interviews/slots/${id}`, { method: 'DELETE' }), 'Slot removed');

  const offer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/interviews/slots', {
        method: 'POST',
        body: { startsAt: new Date(form.startsAt).toISOString(), durationMin: Number(form.durationMin), topic: form.topic },
      });
      toast('Slot added to the board');
      setForm({ ...form, topic: '' });
      setShowForm(false);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <>
      <div className="title-row">
        <h1>Mock interviews</h1>
        <button className="btn" onClick={() => setShowForm(!showForm)} aria-expanded={showForm}>{showForm ? 'Close' : 'Offer a slot'}</button>
      </div>

      {showForm && (
        <form className="log-form" onSubmit={offer}>
          <label>Starts
            <input type="datetime-local" value={form.startsAt} min={toLocalInput(new Date())} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} required />
          </label>
          <label>Length
            <select value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })}>
              <option value={30}>30 minutes</option>
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
            </select>
          </label>
          <label className="wide">What will you interview on?
            <input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} placeholder="Data structures, or OS and DBMS" required minLength={2} maxLength={80} />
          </label>
          <button className="btn primary">Add slot</button>
        </form>
      )}

      <section className="board" aria-label="Open slots" aria-live="polite">
        {slots === null ? (
          <p className="board-empty">Loading the board…</p>
        ) : days.length === 0 ? (
          <p className="board-empty">No slots yet. Offer one and your batchmates can book it.</p>
        ) : (
          days.map(([day, list]) => (
            <div key={day} className="board-day">
              <h2>{fmtDay(list[0].startsAt)}</h2>
              <ul>
                {list.map((s) => {
                  const mine = s.hostId === user?.id;
                  const myBooking = schedule.booked.find((b) => b.slotId === s.id);
                  return (
                    <li key={s.id} className={s.booked && !s.bookedByMe ? 'gone' : ''}>
                      <span className="time">{fmtRange(s.startsAt, s.endsAt)}</span>
                      <span className="what">{s.topic}<small>with {mine ? 'you' : s.hostName}</small></span>
                      <span className="act">
                        {mine ? (
                          s.booked ? <span className="chip">Booked</span> : <button className="chip btn-chip" disabled={pending === s.id} onClick={() => removeSlot(s.id)}>Remove</button>
                        ) : s.bookedByMe && myBooking ? (
                          <>
                            <span className="chip on">Yours</span>
                            <button className="chip btn-chip" disabled={pending === s.id} onClick={() => cancelBooking(s.id, myBooking.bookingId)}>Cancel</button>
                          </>
                        ) : s.booked ? (
                          <span className="chip">Taken</span>
                        ) : (
                          <button className="chip open btn-chip" disabled={pending === s.id} onClick={() => book(s.id)}>{pending === s.id ? 'Booking…' : 'Book'}</button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </section>

      <section className="split">
        <div>
          <h2>You are interviewing</h2>
          {schedule.booked.length === 0 ? <p className="empty">No bookings. Pick an open slot on the board.</p> : (
            <ul className="rows">
              {schedule.booked.map((b) => (
                <li key={b.bookingId}>
                  <span className="row-main">{fmtDay(b.startsAt)}, {fmtRange(b.startsAt, b.endsAt)}<span className="muted"> {b.topic} with {b.hostName}</span></span>
                  <button className="link danger" onClick={() => cancelBooking(b.slotId, b.bookingId)}>Cancel</button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h2>You are hosting</h2>
          {schedule.hosting.length === 0 ? <p className="empty">You have not offered a slot. Helping others practise is the best way to learn.</p> : (
            <ul className="rows">
              {schedule.hosting.map((h) => (
                <li key={h.id}>
                  <span className="row-main">{fmtDay(h.startsAt)}, {fmtRange(h.startsAt, h.endsAt)}<span className="muted"> {h.topic}. {h.studentName ? `${h.studentName} booked it` : 'Waiting for a student'}</span></span>
                  {h.bookingId ? <button className="link danger" onClick={() => cancelBooking(h.id, h.bookingId!)}>Cancel</button> : <button className="link danger" onClick={() => removeSlot(h.id)}>Remove</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </>
  );
}

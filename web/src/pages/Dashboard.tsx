import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, LeaderRow, Schedule, Summary } from '../api';
import { useAuth } from '../auth';
import { fmtDay, fmtRange, localISODate } from '../format';
import { useLive } from '../live';

export default function Dashboard() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [board, setBoard] = useState<LeaderRow[]>([]);

  const load = useCallback(() => {
    api<Summary>(`/tracker/summary?today=${localISODate()}`).then(setSummary);
    api<Schedule>('/interviews/schedule').then(setSchedule);
    api<{ rows: LeaderRow[] }>('/tracker/leaderboard?period=week').then((r) => setBoard(r.rows));
  }, []);
  useEffect(load, [load]);
  useLive('leaderboard:updated', load);
  useLive('slots:changed', load);

  const upcoming = [
    ...(schedule?.booked.map((b) => ({ key: `b${b.bookingId}`, startsAt: b.startsAt, endsAt: b.endsAt, text: `${b.topic} with ${b.hostName}` })) ?? []),
    ...(schedule?.hosting.filter((h) => h.studentName).map((h) => ({ key: `h${h.id}`, startsAt: h.startsAt, endsAt: h.endsAt, text: `${h.topic}, you are interviewing ${h.studentName}` })) ?? []),
  ].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const next = upcoming[0];
  const me = board.find((r) => r.userId === user?.id);

  return (
    <>
      <h1>Hi {user?.name.split(' ')[0]}</h1>

      <section className="split">
        <div>
          <h2>Your streak</h2>
          {summary ? (
            summary.total === 0 ? (
              <p className="empty">Nothing logged yet. <Link to="/tracker">Log your first problem</Link> to start a streak.</p>
            ) : (
              <>
                <p className="lead">
                  <strong>{summary.streak.current}</strong> {summary.streak.current === 1 ? 'day' : 'days'} in a row
                  <span className="muted"> (best: {summary.streak.longest})</span>
                </p>
                <p className="muted">
                  {summary.total} solved: {summary.byDifficulty.easy} easy, {summary.byDifficulty.medium} medium, {summary.byDifficulty.hard} hard.
                </p>
                {summary.streak.current === 0 && <p>Solve one problem today to start a new streak.</p>}
              </>
            )
          ) : <p className="muted">Loading…</p>}
        </div>

        <div>
          <h2>Next mock interview</h2>
          {next ? (
            <p className="lead">{fmtDay(next.startsAt)}, {fmtRange(next.startsAt, next.endsAt)}<br /><span className="muted">{next.text}</span></p>
          ) : (
            <p className="empty">Nothing booked. <Link to="/interviews">Find a slot</Link>.</p>
          )}
        </div>
      </section>

      <section>
        <h2>This week on the leaderboard</h2>
        {board.length === 0 ? (
          <p className="empty">No one has logged a problem this week yet. Be the first.</p>
        ) : (
          <>
            <ol className="rank">
              {board.slice(0, 5).map((r) => (
                <li key={r.userId} className={r.userId === user?.id ? 'me' : ''}>
                  <span className="rank-n">{r.rank}</span>
                  <span className="rank-name">{r.name}</span>
                  <span className="muted">{r.solved} solved</span>
                  <strong>{r.score} pts</strong>
                </li>
              ))}
            </ol>
            {!me && <p className="muted">Log a problem this week to appear here.</p>}
            <p><Link to="/tracker">See the full leaderboard</Link></p>
          </>
        )}
      </section>
    </>
  );
}

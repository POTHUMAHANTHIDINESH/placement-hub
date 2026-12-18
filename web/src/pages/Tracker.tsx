import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { api, Difficulty, LeaderRow, Paged, Problem, Summary, TOPICS } from '../api';
import { useAuth } from '../auth';
import { fmtDate, localISODate } from '../format';
import { useLive } from '../live';
import { useToast } from '../toast';

function Heatmap({ activity }: { activity: Summary['activity'] }) {
  const cells = useMemo(() => {
    const counts = new Map(activity.map((a) => [a.date, a.count]));
    const today = new Date();
    const days: { date: string; count: number }[] = [];
    for (let i = 83; i >= 0; i--) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
      const key = localISODate(d);
      days.push({ date: key, count: counts.get(key) ?? 0 });
    }
    const offset = new Date(days[0].date + 'T00:00:00').getDay(); // pad so weeks start on Sunday
    return [...Array<null>(offset).fill(null), ...days];
  }, [activity]);
  return (
    <div className="heatmap" role="img" aria-label="Problems solved per day over the last 12 weeks">
      {cells.map((c, i) =>
        c ? <i key={c.date} className={`lv${Math.min(c.count, 3)}`} title={`${c.count} solved on ${fmtDate(c.date + 'T00:00:00')}`} /> : <i key={`p${i}`} className="blank" />,
      )}
    </div>
  );
}

export default function Tracker() {
  const { user } = useAuth();
  const toast = useToast();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [problems, setProblems] = useState<Paged<Problem> | null>(null);
  const [page, setPage] = useState(1);
  const [period, setPeriod] = useState<'all' | 'week'>('week');
  const [board, setBoard] = useState<LeaderRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ title: '', topic: TOPICS[0], difficulty: 'medium' as Difficulty, link: '', solvedOn: localISODate() });

  const loadSummary = useCallback(() => api<Summary>(`/tracker/summary?today=${localISODate()}`).then(setSummary), []);
  const loadProblems = useCallback(() => api<Paged<Problem>>(`/tracker/problems?page=${page}&limit=10`).then(setProblems), [page]);
  const loadBoard = useCallback(() => api<{ rows: LeaderRow[] }>(`/tracker/leaderboard?period=${period}`).then((r) => setBoard(r.rows)), [period]);

  useEffect(() => { loadSummary(); }, [loadSummary]);
  useEffect(() => { loadProblems(); }, [loadProblems]);
  useEffect(() => { loadBoard(); }, [loadBoard]);
  useLive('leaderboard:updated', loadBoard); // someone else logged a problem

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/tracker/problems', { method: 'POST', body: { ...form, link: form.link || undefined } });
      toast('Problem logged');
      setForm({ ...form, title: '', link: '' });
      setPage(1);
      await Promise.all([loadSummary(), loadProblems(), loadBoard()]);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/tracker/problems/${id}`, { method: 'DELETE' });
      await Promise.all([loadSummary(), loadProblems(), loadBoard()]);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const topMax = Math.max(1, ...(summary?.byTopic.map((t) => t.count) ?? [1]));

  return (
    <>
      <h1>DSA tracker</h1>
      <div className="cols">
        <div className="col-main">
          <h2>Log a problem</h2>
          <form className="log-form" onSubmit={submit}>
            <label className="wide">Problem
              <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Two Sum" required minLength={2} />
            </label>
            <label>Topic
              <select value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })}>
                {TOPICS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <fieldset>
              <legend>Difficulty</legend>
              <div className="seg">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                  <label key={d} className={form.difficulty === d ? 'on' : ''}>
                    <input type="radio" name="difficulty" checked={form.difficulty === d} onChange={() => setForm({ ...form, difficulty: d })} />{d}
                  </label>
                ))}
              </div>
            </fieldset>
            <label>Solved on
              <input type="date" value={form.solvedOn} max={localISODate()} onChange={(e) => setForm({ ...form, solvedOn: e.target.value })} required />
            </label>
            <label>Link (optional)
              <input type="url" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} placeholder="https://leetcode.com/problems/…" />
            </label>
            <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Log problem'}</button>
          </form>

          {summary && summary.total > 0 && (
            <>
              <h2>Last 12 weeks</h2>
              <Heatmap activity={summary.activity} />
              <p className="muted">
                Streak: {summary.streak.current} {summary.streak.current === 1 ? 'day' : 'days'} (best {summary.streak.longest}). {summary.total} solved in total.
              </p>
              <h2>By topic</h2>
              <ul className="bars">
                {summary.byTopic.map((t) => (
                  <li key={t.topic}>
                    <span>{t.topic}</span>
                    <span className="bar"><i style={{ width: `${(t.count / topMax) * 100}%` }} /></span>
                    <span className="muted">{t.count}</span>
                  </li>
                ))}
              </ul>
            </>
          )}

          <h2>Your log</h2>
          {problems && problems.items.length === 0 ? (
            <p className="empty">Nothing here yet. Log a problem above and it will show up on the leaderboard straight away.</p>
          ) : (
            <>
              <ul className="rows">
                {problems?.items.map((p) => (
                  <li key={p.id}>
                    <span className="row-main">
                      {p.link ? <a href={p.link} target="_blank" rel="noreferrer">{p.title}</a> : p.title}
                      <span className="muted"> {p.topic}</span>
                    </span>
                    <span className={`tag ${p.difficulty}`}>{p.difficulty}</span>
                    <span className="muted">{fmtDate(p.solvedOn + 'T00:00:00')}</span>
                    <button className="link danger" onClick={() => remove(p.id)} aria-label={`Delete ${p.title}`}>Delete</button>
                  </li>
                ))}
              </ul>
              {problems && problems.pages > 1 && (
                <div className="pager">
                  <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <span>Page {problems.page} of {problems.pages}</span>
                  <button className="btn" disabled={page >= problems.pages} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              )}
            </>
          )}
        </div>

        <aside className="col-side">
          <div className="side-head">
            <h2>Leaderboard</h2>
            <div className="seg small" role="tablist">
              <button role="tab" aria-selected={period === 'week'} className={period === 'week' ? 'on' : ''} onClick={() => setPeriod('week')}>This week</button>
              <button role="tab" aria-selected={period === 'all'} className={period === 'all' ? 'on' : ''} onClick={() => setPeriod('all')}>All time</button>
            </div>
          </div>
          {board.length === 0 ? (
            <p className="empty">No one has logged a problem {period === 'week' ? 'this week' : 'yet'}.</p>
          ) : (
            <ol className="rank">
              {board.slice(0, 15).map((r) => (
                <li key={r.userId} className={r.userId === user?.id ? 'me' : ''}>
                  <span className="rank-n">{r.rank}</span>
                  <span className="rank-name">{r.name}</span>
                  <strong>{r.score}</strong>
                </li>
              ))}
            </ol>
          )}
          <p className="muted small">Easy 1 point, medium 2, hard 3. Updates live.</p>
        </aside>
      </div>
    </>
  );
}

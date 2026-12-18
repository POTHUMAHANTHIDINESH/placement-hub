import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, Difficulty, Experience, Paged } from '../api';
import { useAuth } from '../auth';
import { fmtDate } from '../format';
import { useToast } from '../toast';

type Outcome = Experience['outcome'];
const OUTCOME_LABEL: Record<Outcome, string> = { selected: 'Selected', rejected: 'Not selected', waiting: 'Waiting' };

export default function Experiences() {
  const { user } = useAuth();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [outcome, setOutcome] = useState<'' | Outcome>('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Experience> | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [writing, setWriting] = useState(false);
  const [form, setForm] = useState({ company: '', role: '', year: new Date().getFullYear(), difficulty: 'medium' as Difficulty, outcome: 'selected' as Outcome, title: '', body: '' });

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(q.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const load = useCallback(() => {
    const p = new URLSearchParams({ page: String(page), limit: '8' });
    if (debounced) p.set('q', debounced);
    if (outcome) p.set('outcome', outcome);
    api<Paged<Experience>>(`/experiences?${p}`).then(setData).catch((e) => toast(e.message, 'error'));
  }, [page, debounced, outcome, toast]);
  useEffect(load, [load]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api('/experiences', { method: 'POST', body: { ...form, year: Number(form.year) } });
      toast('Experience published');
      setWriting(false);
      setForm({ ...form, title: '', body: '' });
      setPage(1);
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/experiences/${id}`, { method: 'DELETE' });
      load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  return (
    <>
      <div className="title-row">
        <h1>Interview experiences</h1>
        <button className="btn" onClick={() => setWriting(!writing)} aria-expanded={writing}>{writing ? 'Close' : 'Share yours'}</button>
      </div>

      {writing && (
        <form className="log-form" onSubmit={submit}>
          <label>Company<input value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} required minLength={2} /></label>
          <label>Role<input value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} required minLength={2} placeholder="SDE Intern" /></label>
          <label>Year<input type="number" value={form.year} min={2015} max={new Date().getFullYear() + 1} onChange={(e) => setForm({ ...form, year: Number(e.target.value) })} required /></label>
          <label>Difficulty
            <select value={form.difficulty} onChange={(e) => setForm({ ...form, difficulty: e.target.value as Difficulty })}>
              <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
            </select>
          </label>
          <label>Result
            <select value={form.outcome} onChange={(e) => setForm({ ...form, outcome: e.target.value as Outcome })}>
              <option value="selected">Selected</option><option value="rejected">Not selected</option><option value="waiting">Waiting</option>
            </select>
          </label>
          <label className="wide">Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required minLength={5} maxLength={140} placeholder="Two coding rounds and one HR round" /></label>
          <label className="wide">What was asked, and what would you do differently?
            <textarea rows={6} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required minLength={50} maxLength={6000} />
            <small>{form.body.length} / 6000 (at least 50)</small>
          </label>
          <button className="btn primary">Publish</button>
        </form>
      )}

      <div className="filters">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search companies, topics, questions: deadlocks, SQL joins…" aria-label="Search experiences" />
        <select value={outcome} onChange={(e) => { setOutcome(e.target.value as '' | Outcome); setPage(1); }} aria-label="Filter by result">
          <option value="">Any result</option><option value="selected">Selected</option><option value="rejected">Not selected</option><option value="waiting">Waiting</option>
        </select>
      </div>

      {data === null ? <p className="muted">Loading…</p> : data.items.length === 0 ? (
        <p className="empty">{debounced || outcome ? 'No experiences match. Try fewer words.' : 'No experiences yet. Be the first to share one.'}</p>
      ) : (
        <>
          <p className="muted">{data.total} {data.total === 1 ? 'experience' : 'experiences'}</p>
          <ul className="exp">
            {data.items.map((x) => (
              <li key={x.id}>
                <button className="exp-head" onClick={() => setOpen(open === x.id ? null : x.id)} aria-expanded={open === x.id}>
                  <span className="exp-title">{x.title}</span>
                  <span className="muted">{x.company}, {x.role}, {x.year}</span>
                  <span className="exp-tags"><span className={`tag ${x.difficulty}`}>{x.difficulty}</span><span className={`tag res-${x.outcome}`}>{OUTCOME_LABEL[x.outcome]}</span></span>
                </button>
                {open === x.id && (
                  <div className="exp-body">
                    <p>{x.body}</p>
                    <p className="muted small">Shared by {x.authorName} on {fmtDate(x.createdAt)}
                      {(x.authorId === user?.id || user?.role === 'admin') && <> <button className="link danger" onClick={() => remove(x.id)}>Delete</button></>}
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {data.pages > 1 && (
            <div className="pager">
              <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {data.page} of {data.pages}</span>
              <button className="btn" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </>
  );
}

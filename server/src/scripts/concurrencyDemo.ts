export {};
/* Proves slot booking is race-free against a RUNNING server: N students hit "book" for one slot at once.
   Usage: npm run demo:concurrency -- [http://localhost:4000] [50] */
const base = process.argv[2] ?? 'http://localhost:4000';
const n = Number(process.argv[3] ?? 50);

async function api(path: string, init: { method?: string; token?: string; body?: unknown } = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method: init.method ?? 'GET',
    headers: { 'Content-Type': 'application/json', ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) as any };
}

async function main() {
  const run = Date.now();
  const mk = async (label: string) => {
    const r = await api('/auth/register', { method: 'POST', body: { name: `${label} ${run}`, email: `${label}.${run}@demo.dev`, password: 'password123' } });
    if (r.status !== 201) throw new Error(`register failed: ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.token as string;
  };
  const host = await mk('host');
  const students: string[] = [];
  for (let i = 0; i < n; i++) students.push(await mk(`s${i}`));

  const slot = await api('/interviews/slots', {
    method: 'POST', token: host,
    body: { startsAt: new Date(Date.now() + 86_400_000).toISOString(), durationMin: 30, topic: 'Concurrency demo' },
  });
  console.log(`Created slot ${slot.body.id}. Sending ${n} booking requests at the same instant...`);

  const t0 = performance.now();
  const results = await Promise.all(students.map((t) => api(`/interviews/slots/${slot.body.id}/book`, { method: 'POST', token: t })));
  const ms = Math.round(performance.now() - t0);
  const count = (code: number) => results.filter((r) => r.status === code).length;
  console.log(`Done in ${ms} ms: booked=${count(201)}, conflict=${count(409)}, rate-limited=${count(429)}, other=${n - count(201) - count(409) - count(429)}`);
  console.log(count(201) === 1 ? 'PASS: exactly one student got the slot.' : 'FAIL: expected exactly one booking.');
  process.exitCode = count(201) === 1 ? 0 : 1;
}

main().catch((e) => { console.error(e); process.exit(1); });

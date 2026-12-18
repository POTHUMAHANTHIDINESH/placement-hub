export {};
/* Tiny load tester with no extra dependencies.
   Usage: npm run bench -- /api/tracker/leaderboard [concurrency=50] [seconds=10]
   Run it twice, once normally and once with CACHE_DISABLED=1 on the server, and compare the latency.
   Start the server with GLOBAL_LIMIT_PER_MIN=1000000 so the rate limiter does not interfere. */
const base = process.env.BASE_URL ?? 'http://localhost:4000';
const path = process.argv[2] ?? '/api/tracker/leaderboard';
const concurrency = Number(process.argv[3] ?? 50);
const seconds = Number(process.argv[4] ?? 10);

async function main() {
  const login = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.BENCH_EMAIL ?? 'asha@demo.dev', password: process.env.BENCH_PASSWORD ?? 'password123' }),
  });
  if (!login.ok) throw new Error(`Login failed (${login.status}). Run "npm run seed" first.`);
  const { token } = (await login.json()) as { token: string };

  const latencies: number[] = [];
  let errors = 0;
  const stopAt = Date.now() + seconds * 1000;
  const worker = async () => {
    while (Date.now() < stopAt) {
      const t0 = performance.now();
      try {
        const res = await fetch(base + path, { headers: { Authorization: `Bearer ${token}` } });
        await res.arrayBuffer();
        if (!res.ok) errors++;
      } catch {
        errors++;
      }
      latencies.push(performance.now() - t0);
    }
  };
  console.log(`GET ${path}  concurrency=${concurrency}  duration=${seconds}s`);
  await Promise.all(Array.from({ length: concurrency }, worker));

  latencies.sort((a, b) => a - b);
  const pct = (p: number) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))].toFixed(1);
  console.log(`requests: ${latencies.length} (${(latencies.length / seconds).toFixed(0)}/s), errors: ${errors}`);
  console.log(`latency ms  p50=${pct(50)}  p95=${pct(95)}  p99=${pct(99)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });

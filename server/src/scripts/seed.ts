/* Fills the database with realistic demo data so the app looks alive. Safe to run twice. */
import bcrypt from 'bcryptjs';
import { config } from '../config';
import { migrate, pool } from '../db';
import { redis } from '../redis';

let seed = 42;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)];

const NAMES = ['Asha Rao', 'Vikram Nair', 'Meera Iyer', 'Rohan Gupta', 'Sana Khan', 'Kabir Singh', 'Ananya Das', 'Imran Shaikh', 'Priya Menon', 'Arjun Reddy', 'Neha Joshi', 'Dev Patel'];
const PROBLEMS: [string, string, 'easy' | 'medium' | 'hard'][] = [
  ['Two Sum', 'Arrays', 'easy'], ['Best Time to Buy and Sell Stock', 'Arrays', 'easy'], ['Valid Parentheses', 'Stacks & Queues', 'easy'],
  ['Merge Intervals', 'Arrays', 'medium'], ['Longest Substring Without Repeating Characters', 'Strings', 'medium'],
  ['Number of Islands', 'Graphs', 'medium'], ['Course Schedule', 'Graphs', 'medium'], ['Coin Change', 'Dynamic Programming', 'medium'],
  ['Longest Increasing Subsequence', 'Dynamic Programming', 'medium'], ['LRU Cache', 'Linked List', 'medium'],
  ['Binary Tree Level Order Traversal', 'Trees', 'medium'], ['Lowest Common Ancestor', 'Trees', 'medium'],
  ['Trapping Rain Water', 'Arrays', 'hard'], ['Median of Two Sorted Arrays', 'Binary Search', 'hard'], ['Word Ladder', 'Graphs', 'hard'],
  ['Edit Distance', 'Dynamic Programming', 'hard'], ['Search in Rotated Sorted Array', 'Binary Search', 'medium'],
  ['Kth Largest Element', 'Heaps', 'medium'], ['Subsets', 'Recursion & Backtracking', 'medium'], ['Reverse Linked List', 'Linked List', 'easy'],
  ['Climbing Stairs', 'Dynamic Programming', 'easy'], ['Group Anagrams', 'Strings', 'medium'], ['Single Number', 'Bit Manipulation', 'easy'],
];
const EXPERIENCES = [
  { company: 'Northwind Labs', role: 'SDE Intern', year: 2025, difficulty: 'medium', outcome: 'selected', title: 'Online test, two technical rounds, one HR round', body: 'The online assessment had two array problems and a SQL query on joins. In the first technical round they asked me to design an LRU cache and then discussed indexing in DBMS. The second round was about my projects: why I chose MongoDB, how JWT works, and how I would handle concurrent writes. HR was short and about relocation.' },
  { company: 'Brightpath Systems', role: 'Software Engineer', year: 2025, difficulty: 'hard', outcome: 'rejected', title: 'Heavy on operating systems and graphs', body: 'Forty minutes of operating systems: deadlocks, paging, process scheduling and semaphores. Then a graph problem that needed topological sort. I solved it but too slowly, and I could not explain the time complexity of my first approach clearly. Revise complexity analysis before any technical round.' },
  { company: 'Kiteworks Digital', role: 'Full Stack Developer', year: 2024, difficulty: 'easy', outcome: 'selected', title: 'Practical round: build a small REST API', body: 'They gave me ninety minutes to build a REST API with authentication and pagination, then reviewed my code live. Questions covered status codes, validation, indexes and how I would cache a slow endpoint. Clean structure and tests mattered more than extra features.' },
  { company: 'Northwind Labs', role: 'Data Analyst', year: 2024, difficulty: 'medium', outcome: 'waiting', title: 'SQL window functions and a case study', body: 'Two SQL rounds using window functions and CTEs, then a case study on churn. They wanted me to pick a metric, justify it and explain what I would do with the result. Still waiting for the final decision after three weeks.' },
  { company: 'Meridian Tech', role: 'SDE Intern', year: 2025, difficulty: 'medium', outcome: 'rejected', title: 'Computer networks and system design basics', body: 'The interviewer asked what happens when you type a URL in the browser, the difference between TCP and UDP, and how a load balancer works. Then a small design question about a URL shortener. I knew the theory but had not practised explaining it out loud.' },
];

async function main() {
  await migrate();
  const exists = await pool.query(`SELECT 1 FROM users WHERE email = 'asha@demo.dev'`);
  if (exists.rowCount) {
    console.log('Demo data already present. Nothing to do.');
    return;
  }
  const hash = await bcrypt.hash('password123', config.bcryptRounds);
  const ids: number[] = [];
  for (const name of NAMES) {
    const email = `${name.split(' ')[0].toLowerCase()}@demo.dev`;
    ids.push((await pool.query('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [name, email, hash])).rows[0].id);
  }

  // Problems: each student solves a random subset over the last 45 days, with some streaks.
  for (const [i, id] of ids.entries()) {
    const active = 0.35 + (i % 4) * 0.15; // how consistent this student is
    for (let d = 44; d >= 0; d--) {
      if (rand() > active) continue;
      const [title, topic, difficulty] = pick(PROBLEMS);
      await pool.query(
        `INSERT INTO solved_problems (user_id, title, topic, difficulty, solved_on)
         VALUES ($1, $2, $3, $4, current_date - $5::int) ON CONFLICT DO NOTHING`,
        [id, title, topic, difficulty, d],
      );
    }
  }

  // Slots over the next five days, hosted by the first four students; a few already booked.
  const topics = ['Data structures', 'System design basics', 'Core CS: OS and DBMS', 'Resume and project walkthrough', 'Full stack concepts'];
  for (let day = 1; day <= 5; day++) {
    for (const host of ids.slice(0, 4)) {
      const hour = 9 + Math.floor(rand() * 9);
      await pool.query(
        `INSERT INTO slots (host_id, starts_at, ends_at, topic)
         SELECT $1, t, t + interval '45 minutes', $3 FROM (SELECT (date_trunc('day', now()) + make_interval(days => $2, hours => $4)) AS t) x
         ON CONFLICT DO NOTHING`,
        [host, day, pick(topics), hour],
      ).catch(() => undefined);
    }
  }
  const slots = (await pool.query('SELECT id, host_id FROM slots ORDER BY starts_at LIMIT 8')).rows;
  for (const [i, s] of slots.entries()) {
    if (i % 2) continue;
    const student = ids.find((id) => id !== s.host_id && id > 4)!;
    await pool.query(
      `INSERT INTO bookings (slot_id, student_id, during)
       SELECT id, $2, tstzrange(starts_at, ends_at) FROM slots WHERE id = $1`,
      [s.id, student + i],
    ).catch(() => undefined);
  }

  for (const [i, e] of EXPERIENCES.entries()) {
    await pool.query(
      `INSERT INTO experiences (user_id, company, role, year, difficulty, outcome, title, body, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, now() - make_interval(days => $9))`,
      [ids[i + 4], e.company, e.role, e.year, e.difficulty, e.outcome, e.title, e.body, i * 3],
    );
  }
  await redis.flushdb();
  console.log(`Seeded ${ids.length} students. Sign in with asha@demo.dev / password123`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => { await pool.end(); redis.disconnect(); });

# Placement Hub

<div align="center">

**A full-stack placement preparation platform built for students to track DSA progress, schedule mock interviews, and learn from interview experiences.**

[![CI](https://github.com/POTHUMAHANTHIDINESH/placement-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/POTHUMAHANTHIDINESH/placement-hub/actions/workflows/ci.yml)
[![Deploy on Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/POTHUMAHANTHIDINESH/placement-hub)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Docker](https://img.shields.io/badge/Docker-Ready-2496ED?logo=docker&logoColor=white)](https://www.docker.com/)

[Features](#features) · [Quick Start](#quick-start) · [Architecture](#architecture) · [API](#api-overview) · [Deployment](#deployment) · [Testing](#testing)

</div>

---

## Why Placement Hub?

Placement preparation is usually split across spreadsheets, chat groups, and scattered interview articles. Placement Hub brings a college batch together in one workspace:

- Record solved coding problems and measure consistency.
- Publish and book mock-interview slots without double booking.
- Search and filter real interview experiences.
- Receive live updates when schedules or leaderboards change.

## Features

### DSA Progress Tracker

- Solve history by difficulty and topic.
- Daily streaks and longest streak.
- 12-week activity heatmap.
- Weekly and all-time leaderboard.
- Redis-cached leaderboard with versioned invalidation.

### Mock Interview Board

- Publish 30-, 45-, or 60-minute interview slots.
- Browse upcoming slots and available capacity.
- Manage bookings and hosted interviews from a personal schedule.
- Concurrency-safe slot reservation enforced by PostgreSQL transactions and constraints.

### Interview Experiences

- Share company, role, year, difficulty, outcome, and detailed notes.
- Full-text PostgreSQL search with relevance ranking.
- Filter by company and outcome.
- Paginated, searchable result lists.

### Real-Time Updates

- JWT-authenticated Socket.IO connections.
- Live presence count.
- Automatic refetching for new slots, bookings, cancellations, and leaderboard changes.

## Tech Stack

| Area | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, React Router |
| Backend | Node.js 20, Express, TypeScript |
| Database | PostgreSQL 16 |
| Cache / Rate Limiting | Redis 7 |
| Real-Time | Socket.IO |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Security | Helmet, CORS, request size limits |
| Deployment | Docker, Docker Compose, nginx |
| CI | GitHub Actions |
| Testing | Vitest, Supertest, PostgreSQL, Redis |

## Architecture

```text
                         ┌──────────────────────┐
                         │       Browser        │
                         │ React / TypeScript   │
                         └──────────┬───────────┘
                                    │ HTTPS
                                    ▼
                         ┌──────────────────────┐
                         │         nginx        │
                         │ Static files + proxy │
                         └───────┬───────┬──────┘
                                 │       │
                        /api /WS  │       │
                                 ▼       ▼
                         ┌──────────────────────┐
                         │    Express API       │
                         │ JWT / Zod / Socket.IO│
                         └───────┬───────┬──────┘
                                 │       │
                         PostgreSQL       Redis
                         source of        cache +
                         truth            rate limits
```

The API is stateless and can run behind a load balancer. Shared counters and cache state live in Redis; durable application data lives in PostgreSQL.

## Engineering Highlights

| Challenge | Implementation |
|---|---|
| One slot must not be booked twice | Row locking with `SELECT ... FOR UPDATE`, a partial unique booking index, and database constraints |
| A student must not have overlapping interviews | PostgreSQL exclusion constraint on student ID and time range |
| A host must not offer overlapping slots | PostgreSQL exclusion constraint on host ID and time range |
| Search is fast without another search service | Generated `tsvector`, GIN index, `websearch_to_tsquery`, and relevance ranking |
| Cache invalidation is safe and simple | Versioned Redis keys; writes increment one namespace version instead of scanning keys |
| Brute-force attempts are limited | Atomic Redis `INCR` + `EXPIRE` Lua script with per-IP/email login keys |
| Multiple API instances can migrate safely | PostgreSQL advisory lock applied before migrations run |
| Streaks respect local student dates | The client sends a calendar date and streak calculations use that date |

## Project Structure

```text
placement-hub/
├── server/
│   ├── migrations/          PostgreSQL schema and indexes
│   ├── src/
│   │   ├── routes/          Authentication and feature APIs
│   │   ├── middleware/      JWT authentication and rate limiting
│   │   ├── scripts/         Demo seed, benchmark, and concurrency tools
│   │   ├── app.ts           Express application
│   │   ├── cache.ts         Versioned Redis cache
│   │   ├── db.ts            PostgreSQL pool and migrations
│   │   └── realtime.ts      Socket.IO setup
│   └── tests/               Integration tests
├── web/
│   ├── src/pages/           Application screens
│   ├── src/api.ts           Typed API client
│   ├── src/auth.tsx         Authentication state
│   └── src/live.tsx         Real-time provider
├── docker-compose.yml
└── .github/workflows/ci.yml
```

## Quick Start

### Option 1: Docker

**Requirements:** Docker Desktop or Docker Engine with Compose.

```bash
# Windows PowerShell
Copy-Item .env.example .env

# macOS/Linux
# cp .env.example .env

# Replace JWT_SECRET in .env with a strong random value
docker compose up --build
```

Open **http://localhost:8080**.

Optional demo data:

```bash
docker compose exec api node dist/scripts/seed.js
```

Demo login: `asha@demo.dev` / `password123`

### Option 2: Local Development

**Requirements:** Node.js 20+, PostgreSQL 16, Redis 7.

Terminal 1 - API:

```bash
cd server
Copy-Item .env.example .env  # PowerShell
npm install
npm run dev
```

Optional seed:

```bash
npm run seed
```

Terminal 2 - Web:

```bash
cd web
npm install
npm run dev
```

Open **http://localhost:5173**.

If you linked a Neon project with the Neon CLI, the API loads its `DATABASE_URL` from the root `.env.local` file. That file is ignored by Git and must never be committed.

## Environment Variables

### API

| Variable | Required | Default / Description |
|---|---:|---|
| `DATABASE_URL` | Production | PostgreSQL connection URL |
| `REDIS_URL` | Local development | Redis TCP URL. In production, use this or both Upstash REST variables below. |
| `UPSTASH_REDIS_REST_URL` | Optional | Upstash Redis REST endpoint; required with its token to use Upstash. |
| `UPSTASH_REDIS_REST_TOKEN` | Optional | Secret Upstash REST token. Keep it out of source control. |
| `JWT_SECRET` | Yes | Long random secret, minimum 32 characters in production |
| `CORS_ORIGIN` | Production | Allowed browser origin, for example `https://app.example.com` |
| `ALLOWED_EMAIL_DOMAIN` | No | Restrict registration, for example `nitsri.ac.in` |
| `PORT` | No | API port; defaults to `4000` |
| `CACHE_DISABLED` | No | Set to `1` to bypass Redis caching |
| `GLOBAL_LIMIT_PER_MIN` | No | Global API limit; defaults to `300` |
| `REGISTER_LIMIT_PER_HOUR` | No | Registration limit; defaults to `100` |

### Frontend

| Variable | Required | Description |
|---|---:|---|
| `VITE_API_URL` | Split deployment | API origin. Leave empty for same-origin Docker/nginx setup |

## API Overview

All routes except `/api/health`, `/api/stats`, and `/api/auth/*` require:

```http
Authorization: Bearer <token>
```

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/auth/register` | Create an account |
| `POST` | `/api/auth/login` | Start a JWT session |
| `GET` | `/api/auth/me` | Get the current user |
| `POST` | `/api/tracker/problems` | Log a solved problem |
| `GET` | `/api/tracker/problems` | List solved problems |
| `DELETE` | `/api/tracker/problems/:id` | Remove a solved problem |
| `GET` | `/api/tracker/summary?today=YYYY-MM-DD` | Streaks, activity, totals, and topics |
| `GET` | `/api/tracker/leaderboard?period=week\|all` | Ranked students |
| `POST` | `/api/interviews/slots` | Publish a mock interview slot |
| `GET` | `/api/interviews/slots` | Browse upcoming slots |
| `POST` | `/api/interviews/slots/:id/book` | Book a slot |
| `DELETE` | `/api/interviews/bookings/:id` | Cancel a booking |
| `DELETE` | `/api/interviews/slots/:id` | Remove an unbooked hosted slot |
| `GET` | `/api/interviews/schedule` | View hosted and booked interviews |
| `POST` | `/api/experiences` | Share an interview experience |
| `GET` | `/api/experiences?q=&company=&outcome=&page=` | Search, filter, and paginate experiences |
| `DELETE` | `/api/experiences/:id` | Remove an experience |
| `GET` | `/api/stats` | Public platform counters |
| `GET` | `/api/health` | Database and Redis health probe |

## Testing

The integration suite uses real PostgreSQL and Redis services; it does not mock database or cache behavior.

Create the test database:

```bash
createdb placementhub_test
```

Run the server tests:

```bash
cd server
npm test
```

Run type checks and builds:

```bash
cd server
npm run typecheck
npm run build

cd ../web
npm run build
```

Coverage includes authentication and rate limits, streak calculations, leaderboard caching, full-text search, pagination, concurrent booking races, overlapping bookings, overlapping slots, cancellation, and schedule state.

## Concurrency Demo

Start the application, then demonstrate that exactly one student wins a race for a slot:

```bash
cd server
npm run demo:concurrency -- http://localhost:4000 50
```

## Benchmarking

```bash
cd server
npm run bench -- /api/tracker/leaderboard 50 10
```

Restart the API with `CACHE_DISABLED=1` and run the same command again to compare cached and uncached latency.

## Deployment

### Render (one-click deployment)

For a free setup that avoids Render's expiring free database, create:

1. A free PostgreSQL project on [Neon](https://console.neon.tech/) (choose PostgreSQL 16 and copy its connection string; Neon supports the `btree_gist` extension this app needs).
2. A free Redis database on [Upstash](https://console.upstash.com/) and copy its REST URL and token.
3. Click the **Deploy on Render** button at the top of this README, sign in, and select **Apply**. When prompted, paste the Neon connection string into `DATABASE_URL`, and Upstash credentials into `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`. These are stored as Render environment secrets; do not commit them to GitHub or share them in chat.

The app serves the frontend and API from one origin, so the generated `onrender.com` address is the link you can put on your resume. New commits pushed to `main` deploy automatically.

This keeps the app and data on free tiers within their quotas, but it is not an uptime guarantee: Render's free web service sleeps after 15 minutes of inactivity and can take about a minute to wake; Neon Free scales the database to zero after inactivity and has monthly compute, storage, and data-transfer limits; Upstash Free has command, storage, and bandwidth limits. Exceeding quotas may interrupt service or incur charges depending on provider billing settings. Monitor each provider's usage and set billing/spend controls where available. Free-tier terms and quotas can change.

### Docker on a VPS

```bash
docker compose up -d --build
```

Place Caddy or nginx with TLS in front of port `8080`, set a strong `JWT_SECRET`, and set `CORS_ORIGIN` for the deployed web origin.

### Other Managed Platforms

1. Create managed PostgreSQL and Redis instances.
2. Deploy `server/` as a Docker web service.
3. Set `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, and `CORS_ORIGIN`.
4. Build `web/` with `VITE_API_URL=https://api.example.com`, or serve the frontend and API from one origin using the root `Dockerfile`.
5. Use HTTPS for both browser and WebSocket traffic.
6. Configure repository secrets `API_DEPLOY_HOOK` and `WEB_DEPLOY_HOOK` for automatic deploy triggers after merges to `main`.

> The API Docker image includes a health check on `/api/health`.

## CI/CD

GitHub Actions validates:

- Server TypeScript compilation.
- Integration tests with PostgreSQL and Redis.
- Frontend production build.
- Server and web Docker images.
- Optional deploy-hook triggers on `main`.

## Security Notes

- Production startup rejects missing database, Redis, CORS, or JWT configuration.
- JWT secrets must be at least 32 characters in production.
- Passwords are hashed with bcrypt.
- API responses and JSON bodies use Zod validation and centralized error handling.
- Registration can be restricted to a college email domain.
- Redis rate limiting fails open when Redis is unavailable, keeping the application available.

## Known Limitations

- Rate limiting uses fixed windows, so allowance can reset sharply at a window boundary.
- Email verification is not implemented.
- Realtime events contain change notifications; clients refetch authoritative data.
- Post-interview feedback, reminders, and administrative tools are planned future features.

## Contributing

Contributions are welcome.

1. Fork the repository.
2. Create a feature branch.
3. Make a focused change.
4. Run type checks, builds, and relevant tests.
5. Open a pull request with a clear description and verification steps.

## License

License information will be added before a public release.

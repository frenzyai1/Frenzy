# FRENZY METHOD

**Your Quality. Preserved.** — a free-forever, unlimited TikTok video quality optimizer.

Upload MP4/MOV videos (up to 1 GB each), inspect them with FFprobe, get a TikTok readiness report, optimize them with real FFmpeg processing, compare before/after, and download the result.

> **100% FREE — UNLIMITED VIDEO OPTIMIZATION.** No credits. No subscriptions. No payment gateway. No paywalls. Every account gets every feature.

---

## Features

| Area | What you get |
|---|---|
| **Accounts** | Email/password registration, email verification, password reset, Google OAuth, profile & connected accounts, sign out everywhere, self-service account deletion |
| **Optimizer** | Drag-and-drop multi-file uploads straight to private S3 storage (signed URLs, live progress), magic-byte + FFprobe validation, preview player |
| **Analyzer** | Full metadata (resolution, rotation, fps, codec/profile, bit depth, color, bitrates, audio, fast-start) and a TikTok readiness score with per-check guidance |
| **Profiles** | *Quality Preservation* (stream-copies when already compatible), *TikTok Standard* (1080×1920 · 30 fps · H.264), *High Quality* (1080×1920 · up to 60 fps · CRF 17), *Custom* (codec, CRF, preset, resolution, fit, fps, bitrate cap, audio, loudness) |
| **Processing** | Redis + BullMQ queue, dedicated FFmpeg worker processes, live progress, queue position, cancel, automatic retry for recoverable errors, horizontal scaling |
| **Results** | Synchronized before/after player, metadata diff, readiness score before/after, unlimited downloads |
| **History** | Search, status filter, pagination, download, delete |
| **Admin** | Users (search, disable/enable, roles, force sign-out, delete), all jobs (retry/cancel), live queue health + pause/resume, worker heartbeats (load, memory, disk, throughput), storage consumption, upload failures & system errors, infrastructure limits, maintenance mode, announcement banner, audit log |
| **Transparency** | Public `/status` page with live capacity, estimated wait and every safeguard value |

## Tech stack

Next.js 16 (App Router, TypeScript) · Tailwind CSS v4 · Auth.js v5 · PostgreSQL + Prisma 6 · Redis + BullMQ · FFmpeg/FFprobe · S3-compatible storage (AWS S3, Cloudflare R2, MinIO, …) · Vitest · Playwright.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit together.

---

## Quick start (Docker)

```bash
cp .env.example .env
# Set AUTH_SECRET (openssl rand -base64 32) and ADMIN_EMAILS=<your email>
docker compose up -d --build
```

- App: http://localhost:3000 — register with the email you put in `ADMIN_EMAILS` to become an administrator.
- Verification emails land in **Mailpit**: http://localhost:8025
- Storage console (MinIO): http://localhost:9001
- More FFmpeg capacity: `docker compose up -d --scale worker=4`

The `migrate` service runs database migrations, seeds the optimization profiles and creates the private bucket with CORS before the web and worker containers start.

## Quick start (without Docker)

Requirements: Node.js 22+, PostgreSQL 14+, Redis 6.2+, FFmpeg 5+ (`ffmpeg` and `ffprobe` on `PATH`), and an S3-compatible bucket (MinIO works locally).

```bash
npm install
cp .env.example .env          # fill in AUTH_SECRET, DATABASE_URL, REDIS_URL, S3_* …
npm run db:migrate            # apply migrations
npm run db:seed               # seed the 4 optimization profiles
npm run storage:setup         # create/secure the bucket and apply CORS for APP_URL
npm run dev                   # web app on http://localhost:3000
npm run worker                # in another terminal: FFmpeg worker (run as many as you like)
```

Without SMTP configured, verification and reset links are printed in the web server's log.

On **Windows**, follow [docs/SETUP.md → Local development on Windows](docs/SETUP.md#8-local-development-on-windows). If sign-up or login misbehaves, see [Troubleshooting](docs/SETUP.md#9-troubleshooting).

Make yourself admin: put your email in `ADMIN_EMAILS` before registering, or run `npm run admin:promote -- you@example.com`.

---

## Configuration — external credentials

All settings live in `.env` (documented in [.env.example](.env.example)). Step-by-step provider guides are in [docs/SETUP.md](docs/SETUP.md). Summary:

| What | Required | Variables | Where to get it |
|---|---|---|---|
| Auth secret | **Yes** | `AUTH_SECRET` | `openssl rand -base64 32` |
| PostgreSQL | **Yes** | `DATABASE_URL` | Any Postgres 14+ (RDS, Neon, Supabase, Cloud SQL, self-hosted) |
| Redis | **Yes** | `REDIS_URL` | A persistent Redis with `maxmemory-policy noeviction` (ElastiCache, Redis Cloud, self-hosted) |
| Object storage | **Yes** | `S3_*` | AWS S3 / Cloudflare R2 / MinIO / Backblaze B2 / Wasabi — a **private** bucket + access key |
| SMTP | For production | `SMTP_*`, `MAIL_FROM` | Resend, Postmark, Amazon SES, Mailgun, SendGrid … |
| Google OAuth | Optional | `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | Google Cloud Console → OAuth client (redirect URI `${APP_URL}/api/auth/callback/google`) |

---

## Free & unlimited — and honest about capacity

- There is **no** credit, wallet, plan, subscription, payment, invoice or quota model anywhere in the database or code.
- Accounts have **no per-day/per-month video limits**. Users can process as many videos as they want; completed jobs never count against anything.
- Hardware is finite, so the platform uses **infrastructure safeguards that apply equally to every account** and never depend on payment. They are configurable in *Admin → Limits & maintenance* and published on `/status`:

| Safeguard | Default | Protects |
|---|---|---|
| Max file size | 1 GB (hard ceiling) | Storage bandwidth |
| Simultaneous uploads per account | 3 | Bandwidth, abuse |
| Queued/processing jobs per account *at the same time* | 10 | Fair queue access (finished jobs never count) |
| Max input duration / dimension | 60 min / 4096 px | Worker CPU, memory, disk |
| API & upload burst rate limits | 300/min, 30/min | Automated abuse |
| Sign-up & login rate limits | per IP | Credential stuffing |
| Retention | originals 7 days, results 30 days (0 = keep) | Storage cost |

- When all workers are busy, jobs **wait in the queue** with a visible position and estimated wait — they are never dropped. Crashed or restarted workers' jobs are re-queued automatically (BullMQ stall detection plus a reconciliation task every 5 minutes).
- Storage is not infinite: files follow the published retention policy and users can delete anything at any time.

---

## Testing

```bash
npm run lint && npm run typecheck
npm test                      # unit tests (profiles, settings, analyzer, FFmpeg planner, signatures)
npm run test:integration      # real Postgres + Redis + S3 + FFmpeg + BullMQ worker process
npm run build && npm start    # then, with `npm run worker` running:
npm run test:e2e              # Playwright: desktop + mobile journeys, admin flows
```

Integration tests need a disposable database (default `postgresql://frenzy:frenzy@localhost:5432/frenzy_test`, override with `TEST_DATABASE_URL`) and an S3 endpoint at `http://127.0.0.1:9000` (override with `TEST_S3_ENDPOINT`; `pip install "moto[server]" && moto_server -p 9000` works). The test database is wiped before each run, and setup refuses to run against a database whose name doesn't end in `_test`.

E2E tests expect the app to use `MAIL_TRANSPORT=file` with `MAIL_FILE_DIR=tmp/dev-mail` so they can read verification emails, and a raised `REGISTER_RATE_LIMIT_PER_HOUR` because every test signs up from the same IP.

### Acceptance criteria → tests

| # | Requirement | Covered by |
|---|---|---|
| 1 | Users can register for free | `tests/integration/auth.test.ts`, `e2e/user-flow.spec.ts` |
| 2 | Users can log in for free | `e2e/user-flow.spec.ts`, `e2e/admin.spec.ts` |
| 3 | No credit balance exists | schema has no such model; `auth.test.ts` asserts no billing columns; `expectNoPaywall()` on every E2E page |
| 4 | No credit deduction occurs | `pipeline.test.ts` › "processes more videos than any plan-style quota would allow" |
| 5 | No paid subscription exists | `profiles.test.ts` › "contains no credit, plan or subscription settings" |
| 6 | No payment gateway is required | no payment dependency or route; full flows pass without one |
| 7 | All video profiles are accessible | `e2e/user-flow.spec.ts` selects all four; `pipeline.test.ts` encodes with each |
| 8 | Users can process multiple videos | multi-file upload + 3 jobs in `user-flow.spec.ts`; 12+ jobs in `pipeline.test.ts` |
| 9 | Users can download results | `user-flow.spec.ts` downloads and checks the file; `pipeline.test.ts` verifies bytes |
| 10 | Processing history works | `user-flow.spec.ts` search / filter / delete |
| 11 | Admin can monitor the processing system | `e2e/admin.spec.ts` (stats, workers, queue pause/resume, storage, events, audit) |
| 12 | Works on mobile and desktop | `e2e/mobile.spec.ts` (Pixel 7, no horizontal overflow) + desktop specs |

---

## Project structure

```
prisma/              schema, migrations, seed (processing profiles, optional admin)
src/app/             Next.js routes — landing, auth pages, /dashboard, /admin, /status, /api
src/components/      UI kit, layout shell, optimizer, job view, admin widgets
src/lib/             auth/session, db, redis, queue, storage, settings, rate limits, media service
src/lib/video/       profiles, FFprobe parsing, TikTok analyzer, FFmpeg argument planner, signatures
src/worker/          analyze, transcode and maintenance processors
worker/index.ts      worker process entrypoint (BullMQ workers + heartbeats + schedulers)
scripts/             storage setup, admin promotion
tests/               unit + integration tests (Vitest)
e2e/                 Playwright end-to-end tests
docs/                setup guide and architecture
```

---

## License

[MIT](LICENSE) © 2026 frenzyai1

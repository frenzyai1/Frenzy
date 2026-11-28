# Architecture

```mermaid
flowchart LR
  B[Browser] -- pages / JSON API --> W[Next.js web app]
  B -- signed PUT / GET (video bytes) --> S[(S3-compatible storage)]
  W -- Prisma --> P[(PostgreSQL)]
  W -- enqueue / rate limits --> R[(Redis · BullMQ)]
  R -- jobs --> F1[FFmpeg worker 1]
  R -- jobs --> F2[FFmpeg worker N]
  F1 & F2 -- download original / upload result --> S
  F1 & F2 -- status, progress, metadata --> P
  F1 & F2 -- heartbeats --> R
```

The web app never handles video bytes. Uploads and downloads go directly between the browser and storage through short-lived signed URLs. That keeps the web tier small and lets uploads reach 1 GB without app server limits.

## Request flow

1. **Upload**: `POST /api/uploads` validates the extension and MIME type, the size (≤ 1 GB), maintenance mode, the burst rate limit and simultaneous uploads. It creates a `VideoAsset (PENDING_UPLOAD)` and returns a signed PUT URL. The browser uploads with progress.
2. **Complete**: `POST /api/uploads/:id/complete` sends `HEAD`s the object and checks that its size matches what was declared. The asset becomes `UPLOADED` and an `analyze` job is queued.
3. **Analyze** (worker, `frenzy-analyze` queue):
   - The first bytes must be an ISO-BMFF/QuickTime atom (magic bytes). Renamed executables, images and scripts are rejected.
   - FFprobe reads the object through a signed URL (or a local copy as a fallback). The checks: video stream present, mp4/mov container, duration and dimension limits.
   - Top-level atoms are walked to detect fast-start.
   - It writes `VideoMetadata`, the TikTok readiness report and a thumbnail, and sets the asset to `READY`, or `REJECTED` with a reason (logged as an upload failure).
4. **Optimize**: `POST /api/jobs` checks the active-job safeguard, resolves the profile into a full settings snapshot, creates the `ProcessingJob (QUEUED)` and enqueues it. If Redis is unreachable, the job still exists in Postgres and the reconciler enqueues it later.
5. **Transcode** (worker, `frenzy-process` queue):
   - Checks free disk (3× the input size plus headroom).
   - Downloads the original.
   - Builds the FFmpeg arguments from validated numbers only (`src/lib/video/ffmpeg-args.ts`), with no shell and no user strings.
   - Runs FFmpeg with `-progress` parsing, a cancel flag check every 2 s, and a duration-based timeout.
   - Verifies the output with FFprobe, uploads it under `processed/` plus a thumbnail, and marks the job `COMPLETED`.
   - The scratch directory is always removed.
6. **Download**: `GET /api/jobs/:id/download` records a `DownloadRecord` and redirects to a 15-minute signed URL with `Content-Disposition: attachment`.

## Reliability

| Mechanism | Where |
|---|---|
| Retries with exponential backoff (3 attempts, 30 s base) for recoverable errors: network, storage, disk full | `DEFAULT_JOB_OPTIONS`, `CapacityError` |
| Permanent failures (invalid media, FFmpeg errors, timeouts) fail fast with a clear reason and notification | `PermanentError` → BullMQ `UnrecoverableError` |
| Worker crash → job lock expires → BullMQ re-queues it as *stalled* | `lockDuration`, `maxStalledCount` |
| DB/queue drift (e.g. Redis restored from an old snapshot) → reconciler re-enqueues jobs every 5 min | `src/worker/maintenance.ts › reconcileQueues` |
| Request paths never wait on Redis. A fail-fast connection plus explicit timeouts: rate limits fall back to an in-memory window, enqueue failures leave the job in Postgres for the reconciler, and monitoring reports "degraded". Only BullMQ *workers* use a blocking (`maxRetriesPerRequest: null`) connection. | `src/lib/redis.ts`, `src/lib/rate-limit.ts`, `src/lib/queue.ts` |
| SMTP calls have connect/greeting/socket timeouts. A failed verification or reset email is logged to *Errors & events* and never fails sign-up. | `src/lib/mail.ts`, `src/lib/account.ts` |
| Graceful shutdown waits for in-flight jobs (`stop_grace_period: 10m`) | `worker/index.ts` |
| Idempotent processors (completed/canceled jobs are skipped on replay) | `transcodeJob`, `analyzeAsset` |
| Abandoned uploads, expired files and stale scratch dirs are cleaned automatically | maintenance task every 15 min |

## Scaling

- **Web**: stateless (JWT sessions), so run as many instances as needed behind a load balancer.
- **Workers**: run more processes or containers (`docker compose up -d --scale worker=N`). Each takes jobs from the shared queue. `WORKER_CONCURRENCY` sets FFmpeg processes per worker, and `WORKER_ROLE` can split analysis from transcoding across machine types.
- **Queue fairness**: jobs are FIFO. The per-account *active* job cap (default 10) stops one account from filling the queue. It limits concurrency, not total usage.

## Security

- Passwords hashed with bcrypt (cost 12). Login, sign-up, resend, forgot and reset are rate-limited per IP/email. The client IP is taken from the proxy-appended end of `X-Forwarded-For` (`TRUSTED_PROXY_HOPS`), so a forged header can't dodge the limits. A constant-time path is used for unknown emails.
- Verification and reset tokens are random 256-bit values stored as SHA-256 hashes, single-use, and expire after 24 h or 1 h.
- Session validity is checked against the database on every request: disabling a user, resetting a password or "sign out everywhere" takes effect immediately (`sessionVersion`).
- Every file lookup is scoped to the owner, and other users' files return 404. Storage is private, with signed URLs only.
- Admin actions are recorded in `AdminAuditLog`. Admins can't disable or demote themselves or remove the last admin.
- Security headers: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`. Terminate TLS at your proxy/load balancer and add `Strict-Transport-Security` there.
- Dependencies: `npm audit --omit=dev` reports 0 known vulnerabilities in production dependencies. The Prisma 6 CLI (dev/migration-time only, never exposed to user input) pulls in `deepmerge-ts`/`effect` versions with advisories; the fix is the Prisma 7 migration (driver adapters + `prisma.config.ts`), tracked as a follow-up.

## Data model

`User`, `Account`, `Session`, `VerificationToken` (Auth.js) · `UserProfile` · `VideoAsset` (kind `ORIGINAL`/`PROCESSED`) · `VideoMetadata` · `ProcessingProfile` · `ProcessingJob` · `DownloadRecord` · `AdminAuditLog` · `SystemSetting` · `Notification` · `SystemEvent` (operational log behind the admin *Errors & events* view).

There are deliberately no credit, wallet, plan, subscription, payment or invoice tables.

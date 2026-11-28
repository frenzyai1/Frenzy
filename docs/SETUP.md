# Setup guide — external services

Everything is configured through environment variables (see `.env.example`). After changing them, restart the web app **and** the workers.

## 1. Auth secret

```bash
openssl rand -base64 32
```
Put the output in `AUTH_SECRET`. Use the same value on every web instance. Changing it signs everyone out.

## 2. PostgreSQL

Any PostgreSQL 14+ works (Amazon RDS, Google Cloud SQL, Neon, Supabase, Azure, self-hosted).

```
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/frenzy?schema=public&sslmode=require
```
Then run `npm run db:migrate` (applies `prisma/migrations`) and `npm run db:seed` (creates the four built-in profiles). Run `db:migrate` on every deploy before starting the new version.

## 3. Redis

BullMQ stores the job queue in Redis, so it must be **persistent** and must **never evict keys**:

- `appendonly yes` (or a managed Redis with persistence enabled)
- `maxmemory-policy noeviction`

Good options: Amazon ElastiCache / MemoryDB, Redis Cloud, Azure Cache for Redis, or self-hosted Redis 7. Serverless/HTTP-only Redis products are not suitable for BullMQ workers.

```
REDIS_URL=redis://:PASSWORD@HOST:6379      # use rediss:// for TLS
```

## 4. Object storage (S3-compatible, private)

The bucket must stay **private**. Browsers only ever receive short-lived signed URLs (3 h for uploads, 15 min for downloads/previews). Originals, optimized files and thumbnails are kept under separate prefixes (`originals/`, `processed/`, `thumbnails/`).

After configuring, run `npm run storage:setup`. It creates the bucket if missing, applies CORS for `APP_URL` (plus `S3_CORS_EXTRA_ORIGINS`), and turns on public-access blocking where the provider supports it.

### AWS S3
1. Create a bucket (e.g. `frenzy-videos`) with **Block all public access** enabled.
2. Create an IAM user or role with this policy (replace `BUCKET`):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::BUCKET/*" },
       { "Effect": "Allow", "Action": ["s3:ListBucket", "s3:GetBucketCors", "s3:PutBucketCors", "s3:PutBucketPublicAccessBlock"], "Resource": "arn:aws:s3:::BUCKET" }
     ]
   }
   ```
3. Configure:
   ```
   S3_ENDPOINT=
   S3_REGION=us-east-1
   S3_BUCKET=frenzy-videos
   S3_ACCESS_KEY_ID=AKIA...
   S3_SECRET_ACCESS_KEY=...
   S3_FORCE_PATH_STYLE=false
   ```
4. Recommended lifecycle rule: *abort incomplete multipart uploads after 1 day*. The app handles retention itself.

### Cloudflare R2
1. R2 → Create bucket. R2 → Manage API tokens → **Object Read & Write** for that bucket.
2. Configure:
   ```
   S3_ENDPOINT=https://<ACCOUNT_ID>.r2.cloudflarestorage.com
   S3_REGION=auto
   S3_BUCKET=frenzy-videos
   S3_ACCESS_KEY_ID=<token access key id>
   S3_SECRET_ACCESS_KEY=<token secret>
   S3_FORCE_PATH_STYLE=true
   ```
3. Run `npm run storage:setup`, or add a CORS rule in the R2 dashboard allowing `PUT, GET, HEAD` from your `APP_URL` with all headers.

### MinIO (self-hosted)
Already wired in `docker-compose.yml`. If the app reaches MinIO on an internal hostname, set `S3_ENDPOINT=http://minio:9000` and `S3_PUBLIC_ENDPOINT=https://storage.yourdomain.com` (the URL browsers can reach). Signed URLs are generated for the public hostname.

## 5. Email (SMTP)

Used for email verification and password resets. Any SMTP provider works:

| Provider | Host | Port |
|---|---|---|
| Resend | smtp.resend.com | 465 (`SMTP_SECURE=true`) |
| Postmark | smtp.postmarkapp.com | 587 |
| Amazon SES | email-smtp.<region>.amazonaws.com | 587 |
| Mailgun | smtp.mailgun.org | 587 |

```
SMTP_HOST=...
SMTP_PORT=587
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_SECURE=false
MAIL_FROM="FRENZY METHOD <no-reply@yourdomain.com>"
```
Verify your sending domain with the provider (SPF + DKIM) or emails will land in spam. Without `SMTP_HOST`, emails are printed to the server log. That's fine for development only.

## 6. Google OAuth (optional)

1. Open https://console.cloud.google.com/ and create (or select) a project.
2. **APIs & Services → OAuth consent screen**: choose *External*, set the app name (FRENZY METHOD), support email and your domain. The default scopes (`openid`, `email`, `profile`) are enough. Publish the app when you go live (in *Testing* mode only listed test users can sign in).
3. **APIs & Services → Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origin: `https://yourdomain.com` (your `APP_URL`)
   - Authorized redirect URI: `https://yourdomain.com/api/auth/callback/google`
   - For local development also add `http://localhost:3000` and `http://localhost:3000/api/auth/callback/google`.
4. Copy the client ID and secret:
   ```
   AUTH_GOOGLE_ID=xxxxxxxx.apps.googleusercontent.com
   AUTH_GOOGLE_SECRET=GOCSPX-...
   ```
The "Continue with Google" button appears automatically once both are set. Google accounts are linked to an existing account with the same (Google-verified) email. If that existing account never verified its email, its unverified password is discarded to prevent account pre-hijacking.

## 7. Administrators

- Put emails in `ADMIN_EMAILS` (comma-separated). Those accounts become admins when they register or sign in.
- Or promote an existing account: `npm run admin:promote -- you@example.com`
- Or bootstrap one during seeding: set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`, then run `npm run db:seed`.

## 8. Local development on Windows

Everything runs on Windows 10/11 with Node.js 22. You need three local services. The simplest option is **Docker Desktop**:

```powershell
docker run -d --name frenzy-postgres -e POSTGRES_USER=frenzy -e POSTGRES_PASSWORD=frenzy -e POSTGRES_DB=frenzy -p 5432:5432 postgres:16-alpine
docker run -d --name frenzy-redis -p 6379:6379 redis:7-alpine redis-server --appendonly yes --maxmemory-policy noeviction
docker run -d --name frenzy-minio -e MINIO_ROOT_USER=frenzy -e MINIO_ROOT_PASSWORD=frenzy-secret-change-me -p 9000:9000 -p 9001:9001 minio/minio server /data --console-address ":9001"
```

Without Docker:
- **Redis**: Redis has no official native Windows build. Use [Memurai](https://www.memurai.com/) (Redis-compatible Windows service), or Redis inside WSL2 (`sudo apt install redis-server`). `REDIS_URL=redis://localhost:6379` works for both.
- **PostgreSQL**: the official Windows installer from postgresql.org.
- **FFmpeg** (worker only): `winget install Gyan.FFmpeg`, then open a new terminal so `ffmpeg`/`ffprobe` are on `PATH` (or set `FFMPEG_PATH`/`FFPROBE_PATH` to the full `.exe` paths).

Then, in the project folder (PowerShell or the VS Code terminal):

```powershell
npm install
npm run db:migrate
npm run db:seed
npm run storage:setup
npm run dev          # terminal 1 → http://localhost:3000
npm run worker       # terminal 2 → FFmpeg worker
```

Check everything is reachable at http://localhost:3000/api/health. It should return `{"ok":true,"db":true,"redis":true,"storage":true}`.

## 9. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Terminal shows `[redis:app] unavailable: connect ECONNREFUSED` | Redis isn't running or `REDIS_URL` is wrong | Start Redis (see above), then check `/api/health`. Sign-up and login keep working meanwhile: rate limits fall back to memory and new jobs wait in Postgres. |
| `[auth] credentials sign-in rejected (credentials)` | Wrong email or password. This is a normal log line, not a crash. | — |
| `… rejected (email_not_verified)` | The account hasn't clicked its verification link | Without SMTP the link is printed in the `npm run dev` terminal. Or sign in and use "Resend verification email". |
| `[mail] verification email failed` + an entry in Admin → Errors | SMTP host, port or credentials wrong, or the provider is blocking | Fix the `SMTP_*` values. The account is still created; use "Resend verification email". |
| `[register] still waiting at "<stage>"` | A dependency is slow; the stage name says which one | Check that service. Set `LOG_LEVEL=debug` to see timings for every sign-up. |
| Uploads stay "Uploaded" and never analyze | No worker running, or Redis down | Start `npm run worker` and Redis. Pending work is re-queued automatically within 5 minutes. |

## 10. Production checklist

- [ ] HTTPS in front of the web app (`APP_URL` uses `https://`), with `TRUSTED_PROXY_HOPS` set to the number of proxies in front of it
- [ ] `AUTH_SECRET` set, the same on all web instances
- [ ] `npm run db:migrate` runs on every deploy
- [ ] Redis persistent with `noeviction`
- [ ] Bucket private, `npm run storage:setup` run with the production `APP_URL`
- [ ] SMTP configured, with domain SPF/DKIM
- [ ] At least one worker per ~2 vCPU running, each with ≥ 3 GB free scratch disk per concurrent job (`WORKER_TMP_DIR`)
- [ ] The reverse proxy doesn't buffer or limit request bodies for `/api` (uploads go directly to storage, so the app itself never receives video bytes)
- [ ] Monitor `/api/health` (DB + Redis + storage) and *Admin → Queue & workers*

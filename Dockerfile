# syntax=docker/dockerfile:1
# FRENZY METHOD — web application image (Next.js standalone).
FROM node:22-bookworm-slim AS base
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM base AS deps
COPY package.json package-lock.json .npmrc ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS builder
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate && npm run build

# One-off tasks image (migrations, seed, bucket setup) — has the full toolchain.
FROM builder AS tasks
CMD ["sh", "-c", "npx prisma migrate deploy && npx tsx prisma/seed.ts && npx tsx scripts/setup-storage.ts"]

FROM base AS runner
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN groupadd -r frenzy && useradd -r -g frenzy frenzy
COPY --from=builder --chown=frenzy:frenzy /app/.next/standalone ./
COPY --from=builder --chown=frenzy:frenzy /app/.next/static ./.next/static
COPY --from=builder --chown=frenzy:frenzy /app/public ./public
USER frenzy
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]

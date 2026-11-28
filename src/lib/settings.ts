import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/** Hard ceiling for a single upload: 1 GiB. Admins may lower it, never raise it above this. */
export const HARD_MAX_UPLOAD_BYTES = 1024 * 1024 * 1024;

/**
 * Infrastructure safeguards. These are operational protections that apply equally to every
 * account. They are NOT usage quotas: there is no per-day / per-month video limit anywhere.
 */
export const platformSettingsSchema = z.object({
  maintenanceMode: z.boolean(),
  maintenanceMessage: z.string().max(500),
  announcement: z.string().max(500),
  maxUploadMb: z.number().int().min(10).max(1024),
  maxConcurrentUploadsPerUser: z.number().int().min(1).max(20),
  maxActiveJobsPerUser: z.number().int().min(1).max(100),
  maxVideoDurationSec: z.number().int().min(10).max(4 * 3600),
  maxInputDimension: z.number().int().min(720).max(8192),
  apiRateLimitPerMinute: z.number().int().min(10).max(10_000),
  uploadRateLimitPerMinute: z.number().int().min(1).max(1000),
  originalRetentionDays: z.number().int().min(0).max(3650),
  processedRetentionDays: z.number().int().min(0).max(3650),
});

export type PlatformSettings = z.infer<typeof platformSettingsSchema>;

export const DEFAULT_SETTINGS: PlatformSettings = {
  maintenanceMode: false,
  maintenanceMessage: "",
  announcement: "",
  maxUploadMb: 1024,
  maxConcurrentUploadsPerUser: 3,
  maxActiveJobsPerUser: 10,
  maxVideoDurationSec: 3600,
  maxInputDimension: 4096,
  apiRateLimitPerMinute: 300,
  uploadRateLimitPerMinute: 30,
  originalRetentionDays: 7,
  processedRetentionDays: 30,
};

export const SETTING_DESCRIPTIONS: Record<keyof PlatformSettings, string> = {
  maintenanceMode: "Pause new uploads and new jobs. Already-queued jobs keep processing.",
  maintenanceMessage: "Shown to users while maintenance mode is on.",
  announcement: "Optional banner shown on the dashboard and status page.",
  maxUploadMb: "Maximum size of a single upload (hard ceiling 1024 MB).",
  maxConcurrentUploadsPerUser: "Simultaneous in-progress uploads per account (protects storage bandwidth).",
  maxActiveJobsPerUser: "Jobs one account can have queued or processing at the same time. Finished jobs never count.",
  maxVideoDurationSec: "Longest accepted input video, in seconds (protects worker capacity).",
  maxInputDimension: "Largest accepted input width or height, in pixels.",
  apiRateLimitPerMinute: "API requests per account per minute (anti-automation).",
  uploadRateLimitPerMinute: "New uploads per account per minute (anti-automation burst limit).",
  originalRetentionDays: "Days original uploads are kept before automatic deletion (0 = until the user deletes them).",
  processedRetentionDays: "Days optimized outputs are kept before automatic deletion (0 = until the user deletes them).",
};

// Shared on globalThis: Next.js may load separate module instances for pages and route
// handlers, and an admin change must be visible to all of them immediately.
const store = globalThis as unknown as { frenzySettingsCache?: { at: number; value: PlatformSettings } | null };
const CACHE_MS = 5_000;

export async function getSettings(opts: { fresh?: boolean } = {}): Promise<PlatformSettings> {
  const cache = store.frenzySettingsCache;
  if (!opts.fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.value;
  const rows = await prisma.systemSetting.findMany();
  const merged: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    if (row.key in DEFAULT_SETTINGS) merged[row.key] = row.value;
  }
  const parsed = platformSettingsSchema.safeParse(merged);
  const value = parsed.success ? parsed.data : DEFAULT_SETTINGS;
  store.frenzySettingsCache = { at: Date.now(), value };
  return value;
}

export async function updateSettings(patch: Partial<PlatformSettings>, actorId: string | null): Promise<PlatformSettings> {
  const current = await getSettings({ fresh: true });
  const next = platformSettingsSchema.parse({ ...current, ...patch });
  const changedKeys = (Object.keys(patch) as (keyof PlatformSettings)[]).filter((k) => patch[k] !== undefined);
  await prisma.$transaction(
    changedKeys.map((key) =>
      prisma.systemSetting.upsert({
        where: { key },
        create: { key, value: next[key] satisfies Prisma.InputJsonValue, updatedById: actorId },
        update: { value: next[key] satisfies Prisma.InputJsonValue, updatedById: actorId },
      }),
    ),
  );
  store.frenzySettingsCache = { at: Date.now(), value: next };
  return next;
}

export function maxUploadBytes(s: PlatformSettings): number {
  return Math.min(HARD_MAX_UPLOAD_BYTES, s.maxUploadMb * 1024 * 1024);
}

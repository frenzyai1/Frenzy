import type { Prisma } from "@prisma/client";
import type { AnalysisReport } from "@/lib/video/analyzer";

type AssetWithMeta = Prisma.VideoAssetGetPayload<{ include: { metadata: true } }>;

export function metadataDTO(m: AssetWithMeta["metadata"]) {
  if (!m) return null;
  const { raw: _raw, assetId: _a, id: _id, createdAt: _c, ...rest } = m;
  return rest;
}

export type MetadataDTO = NonNullable<ReturnType<typeof metadataDTO>>;

export function assetDTO(a: AssetWithMeta) {
  const servable = a.status === "READY";
  return {
    id: a.id,
    kind: a.kind,
    status: a.status,
    filename: a.originalFilename,
    contentType: a.contentType,
    sizeBytes: Number(a.sizeBytes),
    failureReason: a.failureReason,
    createdAt: a.createdAt.toISOString(),
    expiresAt: a.expiresAt?.toISOString() ?? null,
    thumbnailUrl: servable && a.thumbnailKey ? `/api/assets/${a.id}/thumbnail` : null,
    streamUrl: servable ? `/api/assets/${a.id}/stream` : null,
    downloadUrl: servable ? `/api/assets/${a.id}/download` : null,
    metadata: metadataDTO(a.metadata),
    analysis: (a.analysis as AnalysisReport | null) ?? null,
  };
}

export type AssetDTO = ReturnType<typeof assetDTO>;

type JobFull = Prisma.ProcessingJobGetPayload<{
  include: { inputAsset: { include: { metadata: true } }; outputAsset: { include: { metadata: true } }; profile: true };
}>;

export function jobDTO(j: JobFull, extra: { queuePosition?: number | null } = {}) {
  return {
    id: j.id,
    status: j.status,
    progress: j.progress,
    stage: j.stage,
    attempts: j.attempts,
    profileKey: j.profileKey,
    profileName: j.profile.name,
    settings: j.settings,
    errorCode: j.errorCode,
    errorMessage: j.errorMessage,
    queuedAt: j.queuedAt.toISOString(),
    startedAt: j.startedAt?.toISOString() ?? null,
    completedAt: j.completedAt?.toISOString() ?? null,
    processingMs: j.processingMs,
    createdAt: j.createdAt.toISOString(),
    queuePosition: extra.queuePosition ?? null,
    input: assetDTO(j.inputAsset),
    output: j.outputAsset ? assetDTO(j.outputAsset) : null,
    downloadUrl: j.status === "COMPLETED" && j.outputAsset?.status === "READY" ? `/api/jobs/${j.id}/download` : null,
  };
}

export type JobDTO = ReturnType<typeof jobDTO>;

export const jobInclude = {
  inputAsset: { include: { metadata: true } },
  outputAsset: { include: { metadata: true } },
  profile: true,
} as const;

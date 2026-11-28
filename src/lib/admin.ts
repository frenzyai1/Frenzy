import type { EventCategory, EventLevel, JobStatus, Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/db";

const DAY = 86400_000;

export async function platformStats() {
  const since24 = new Date(Date.now() - DAY);
  const since7 = new Date(Date.now() - 7 * DAY);
  const [users, newUsers7d, disabledUsers, jobsTotal, byStatus, completed24, failed24, avg24, uploadFailures24, errors24] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { createdAt: { gte: since7 } } }),
    prisma.user.count({ where: { disabledAt: { not: null } } }),
    prisma.processingJob.count(),
    prisma.processingJob.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.processingJob.count({ where: { status: "COMPLETED", completedAt: { gte: since24 } } }),
    prisma.processingJob.count({ where: { status: "FAILED", completedAt: { gte: since24 } } }),
    prisma.processingJob.aggregate({ where: { status: "COMPLETED", completedAt: { gte: since24 } }, _avg: { processingMs: true } }),
    prisma.videoAsset.count({ where: { kind: "ORIGINAL", status: { in: ["REJECTED", "FAILED"] }, updatedAt: { gte: since24 } } }),
    prisma.systemEvent.count({ where: { level: "ERROR", createdAt: { gte: since24 } } }),
  ]);
  const status = Object.fromEntries(byStatus.map((s) => [s.status, s._count._all])) as Record<string, number>;
  const finished24 = completed24 + failed24;
  return {
    users,
    newUsers7d,
    disabledUsers,
    jobsTotal,
    queued: status.QUEUED ?? 0,
    processing: status.PROCESSING ?? 0,
    completed: status.COMPLETED ?? 0,
    failed: status.FAILED ?? 0,
    completed24,
    failed24,
    successRate24: finished24 ? Math.round((completed24 / finished24) * 1000) / 10 : null,
    avgProcessingMs24: avg24._avg.processingMs ? Math.round(avg24._avg.processingMs) : null,
    uploadFailures24,
    errors24,
  };
}

export async function storageStats() {
  const [byKind, pending, topUsers] = await Promise.all([
    prisma.videoAsset.groupBy({ by: ["kind"], where: { status: { notIn: ["DELETED", "PENDING_UPLOAD", "FAILED"] } }, _sum: { sizeBytes: true }, _count: { _all: true } }),
    prisma.videoAsset.aggregate({ where: { status: "PENDING_UPLOAD" }, _sum: { sizeBytes: true }, _count: { _all: true } }),
    prisma.videoAsset.groupBy({
      by: ["userId"],
      where: { status: { notIn: ["DELETED", "PENDING_UPLOAD", "FAILED"] } },
      _sum: { sizeBytes: true },
      _count: { _all: true },
      orderBy: { _sum: { sizeBytes: "desc" } },
      take: 8,
    }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: topUsers.map((u) => u.userId) } }, select: { id: true, email: true } });
  const kind = (k: "ORIGINAL" | "PROCESSED") => byKind.find((b) => b.kind === k);
  const originals = Number(kind("ORIGINAL")?._sum.sizeBytes ?? 0);
  const processed = Number(kind("PROCESSED")?._sum.sizeBytes ?? 0);
  return {
    totalBytes: originals + processed,
    originalsBytes: originals,
    originalsCount: kind("ORIGINAL")?._count._all ?? 0,
    processedBytes: processed,
    processedCount: kind("PROCESSED")?._count._all ?? 0,
    pendingBytes: Number(pending._sum.sizeBytes ?? 0),
    pendingCount: pending._count._all,
    topUsers: topUsers.map((u) => ({ userId: u.userId, email: users.find((x) => x.id === u.userId)?.email ?? "deleted", bytes: Number(u._sum.sizeBytes ?? 0), files: u._count._all })),
  };
}

export async function listUsers(query: { q?: string; role?: string; status?: string; page?: number }) {
  const pageSize = 20;
  const page = Math.max(1, query.page ?? 1);
  const where: Prisma.UserWhereInput = {
    ...(query.q ? { OR: [{ email: { contains: query.q, mode: "insensitive" } }, { name: { contains: query.q, mode: "insensitive" } }] } : {}),
    ...(query.role === "ADMIN" || query.role === "USER" ? { role: query.role as Role } : {}),
    ...(query.status === "disabled" ? { disabledAt: { not: null } } : query.status === "active" ? { disabledAt: null } : query.status === "unverified" ? { emailVerified: null } : {}),
  };
  const [total, users] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, email: true, name: true, role: true, emailVerified: true, disabledAt: true, createdAt: true, lastLoginAt: true, _count: { select: { jobs: true } }, accounts: { select: { provider: true } } },
    }),
  ]);
  const storage = await prisma.videoAsset.groupBy({ by: ["userId"], where: { userId: { in: users.map((u) => u.id) }, status: { notIn: ["DELETED", "PENDING_UPLOAD", "FAILED"] } }, _sum: { sizeBytes: true } });
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / pageSize)),
    users: users.map((u) => ({ ...u, storageBytes: Number(storage.find((s) => s.userId === u.id)?._sum.sizeBytes ?? 0) })),
  };
}

export async function listEvents(query: { category?: string; level?: string; page?: number }) {
  const pageSize = 30;
  const page = Math.max(1, query.page ?? 1);
  const categories: EventCategory[] = ["UPLOAD", "PROCESSING", "STORAGE", "AUTH", "WORKER", "SYSTEM"];
  const levels: EventLevel[] = ["INFO", "WARN", "ERROR"];
  const where: Prisma.SystemEventWhereInput = {
    ...(categories.includes(query.category as EventCategory) ? { category: query.category as EventCategory } : {}),
    ...(levels.includes(query.level as EventLevel) ? { level: query.level as EventLevel } : {}),
  };
  const [total, events] = await Promise.all([
    prisma.systemEvent.count({ where }),
    prisma.systemEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / pageSize)), events };
}

export async function listAllJobs(query: { q?: string; status?: string; page?: number }) {
  const pageSize = 25;
  const page = Math.max(1, query.page ?? 1);
  const statuses: JobStatus[] = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELED"];
  const isStatus = (v: string | undefined): v is JobStatus => statuses.includes(v as JobStatus);
  const where: Prisma.ProcessingJobWhereInput = {
    ...(isStatus(query.status) ? { status: query.status } : {}),
    ...(query.q
      ? { OR: [{ inputAsset: { originalFilename: { contains: query.q, mode: "insensitive" } } }, { user: { email: { contains: query.q, mode: "insensitive" } } }, { id: query.q }] }
      : {}),
  };
  const [total, jobs] = await Promise.all([
    prisma.processingJob.count({ where }),
    prisma.processingJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { user: { select: { email: true } }, inputAsset: { select: { originalFilename: true, sizeBytes: true } }, profile: { select: { name: true } } },
    }),
  ]);
  return { total, page, pages: Math.max(1, Math.ceil(total / pageSize)), jobs };
}

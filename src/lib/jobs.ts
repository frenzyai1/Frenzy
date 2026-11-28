import type { JobStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { jobDTO, jobInclude } from "@/lib/serializers";

export const JOB_STATUSES: JobStatus[] = ["QUEUED", "PROCESSING", "COMPLETED", "FAILED", "CANCELED"];

/** Position among all queued jobs platform-wide (FIFO), shown to users for transparency. */
export async function queuePosition(job: { status: JobStatus; queuedAt: Date }) {
  if (job.status !== "QUEUED") return null;
  return (await prisma.processingJob.count({ where: { status: "QUEUED", queuedAt: { lt: job.queuedAt } } })) + 1;
}

export async function getUserJob(userId: string, jobId: string) {
  const job = await prisma.processingJob.findFirst({ where: { id: jobId, userId }, include: jobInclude });
  if (!job) return null;
  return jobDTO(job, { queuePosition: await queuePosition(job) });
}

export interface JobListQuery {
  q?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export async function listUserJobs(userId: string | null, query: JobListQuery) {
  const pageSize = Math.min(100, Math.max(5, query.pageSize ?? 20));
  const page = Math.max(1, query.page ?? 1);
  const where: Prisma.ProcessingJobWhereInput = {
    ...(userId ? { userId } : {}),
    ...(query.status && JOB_STATUSES.includes(query.status as JobStatus) ? { status: query.status as JobStatus } : {}),
    ...(query.q ? { inputAsset: { originalFilename: { contains: query.q.slice(0, 100), mode: "insensitive" } } } : {}),
  };
  const [total, jobs] = await Promise.all([
    prisma.processingJob.count({ where }),
    prisma.processingJob.findMany({ where, include: jobInclude, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { total, page, pageSize, pages: Math.max(1, Math.ceil(total / pageSize)), jobs: jobs.map((j) => jobDTO(j)) };
}

export async function userJobStats(userId: string) {
  const grouped = await prisma.processingJob.groupBy({ by: ["status"], where: { userId }, _count: { _all: true } });
  const by = Object.fromEntries(grouped.map((g) => [g.status, g._count._all])) as Partial<Record<JobStatus, number>>;
  const total = grouped.reduce((a, g) => a + g._count._all, 0);
  return {
    total,
    completed: by.COMPLETED ?? 0,
    processing: (by.PROCESSING ?? 0) + (by.QUEUED ?? 0),
    failed: by.FAILED ?? 0,
    canceled: by.CANCELED ?? 0,
  };
}

import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ApiError, requireApiUser, route } from "@/lib/api";
import { presignDownload } from "@/lib/storage";
import { getClientIp } from "@/lib/request";

/** Unlimited downloads: records the download, then redirects to a 15-minute signed URL. */
export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireApiUser();
  const job = await prisma.processingJob.findFirst({ where: { id: (await params).id, userId: user.id }, include: { outputAsset: true } });
  const out = job?.outputAsset;
  if (!job || job.status !== "COMPLETED" || !out || out.status !== "READY") {
    throw new ApiError(404, "not_found", "This result is not available. It may have expired under the retention policy or been deleted.");
  }
  await prisma.downloadRecord.create({
    data: { userId: user.id, assetId: out.id, jobId: job.id, ip: getClientIp(req.headers), userAgent: req.headers.get("user-agent")?.slice(0, 300) },
  });
  return NextResponse.redirect(await presignDownload(out.storageKey, out.originalFilename), 302);
});

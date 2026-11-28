import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireApiUser, route } from "@/lib/api";
import { ownedReadyAsset } from "@/lib/asset-access";
import { presignDownload } from "@/lib/storage";
import { getClientIp } from "@/lib/request";

export const GET = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireApiUser();
  const asset = await ownedReadyAsset(user.id, (await params).id);
  await prisma.downloadRecord.create({
    data: { userId: user.id, assetId: asset.id, ip: getClientIp(req.headers), userAgent: req.headers.get("user-agent")?.slice(0, 300) },
  });
  return NextResponse.redirect(await presignDownload(asset.storageKey, asset.originalFilename), 302);
});

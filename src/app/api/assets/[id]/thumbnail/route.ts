import { NextResponse } from "next/server";
import { ApiError, requireApiUser, route } from "@/lib/api";
import { ownedReadyAsset } from "@/lib/asset-access";
import { presignDownload } from "@/lib/storage";

export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const asset = await ownedReadyAsset(user.id, (await params).id);
  if (!asset.thumbnailKey) throw new ApiError(404, "not_found", "No thumbnail.");
  const url = await presignDownload(asset.thumbnailKey, "thumbnail.jpg", { inline: true, contentType: "image/jpeg" });
  return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "private, max-age=600" } });
});

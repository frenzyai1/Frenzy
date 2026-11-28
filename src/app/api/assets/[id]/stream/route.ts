import { NextResponse } from "next/server";
import { requireApiUser, route } from "@/lib/api";
import { ownedReadyAsset } from "@/lib/asset-access";
import { presignDownload } from "@/lib/storage";

/** Short-lived inline URL for <video> previews (supports HTTP range requests via storage). */
export const GET = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const asset = await ownedReadyAsset(user.id, (await params).id);
  const url = await presignDownload(asset.storageKey, asset.originalFilename, { inline: true, contentType: asset.contentType });
  return NextResponse.redirect(url, { status: 302, headers: { "cache-control": "private, max-age=600" } });
});

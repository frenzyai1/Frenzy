import { prisma } from "@/lib/db";
import { ApiError } from "@/lib/errors";

/** Loads a servable asset owned by the user, or throws 404 (never reveals other users' files). */
export async function ownedReadyAsset(userId: string, assetId: string) {
  const asset = await prisma.videoAsset.findFirst({ where: { id: assetId, userId, status: "READY" } });
  if (!asset) throw new ApiError(404, "not_found", "File not found or no longer available.");
  return asset;
}

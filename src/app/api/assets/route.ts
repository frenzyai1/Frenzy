import { prisma } from "@/lib/db";
import { json, requireApiUser, route } from "@/lib/api";
import { assetDTO } from "@/lib/serializers";

/** The user's library of original uploads (most recent first). */
export const GET = route(async (req) => {
  const user = await requireApiUser();
  const url = new URL(req.url);
  const take = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 30)));
  const assets = await prisma.videoAsset.findMany({
    where: { userId: user.id, kind: "ORIGINAL", status: { notIn: ["DELETED", "PENDING_UPLOAD"] } },
    include: { metadata: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  return json({ assets: assets.map(assetDTO) });
});

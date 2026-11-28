import { prisma } from "@/lib/db";
import { ApiError, json, requireApiUser, route } from "@/lib/api";
import { deleteAsset } from "@/lib/media";
import { assetDTO } from "@/lib/serializers";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireApiUser();
  const asset = await prisma.videoAsset.findFirst({ where: { id: (await params).id, userId: user.id }, include: { metadata: true } });
  if (!asset) throw new ApiError(404, "not_found", "Video not found.");
  return json({ asset: assetDTO(asset) });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireApiUser();
  await deleteAsset(user.id, (await params).id);
  return json({ ok: true });
});

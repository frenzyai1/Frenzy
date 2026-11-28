import { json, requireApiUser, route } from "@/lib/api";
import { completeUpload } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const asset = await completeUpload(user.id, (await params).id);
  return json({ id: asset.id, status: asset.status });
});

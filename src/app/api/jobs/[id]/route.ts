import { ApiError, json, requireApiUser, route } from "@/lib/api";
import { deleteJob } from "@/lib/media";
import { getUserJob } from "@/lib/jobs";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route<Ctx>(async (_req, { params }) => {
  const user = await requireApiUser();
  const job = await getUserJob(user.id, (await params).id);
  if (!job) throw new ApiError(404, "not_found", "Job not found.");
  return json({ job });
});

export const DELETE = route<Ctx>(async (_req, { params }) => {
  const user = await requireApiUser();
  await deleteJob(user.id, (await params).id);
  return json({ ok: true });
});

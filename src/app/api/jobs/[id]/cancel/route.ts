import { json, requireApiUser, route } from "@/lib/api";
import { cancelJob } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const job = await cancelJob(user.id, (await params).id);
  return json({ id: job.id, status: job.status, stage: job.stage });
});

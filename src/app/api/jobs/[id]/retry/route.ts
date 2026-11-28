import { json, requireApiUser, route } from "@/lib/api";
import { retryJob } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const user = await requireApiUser();
  const job = await retryJob(user.id, (await params).id);
  return json({ id: job.id, status: job.status });
});

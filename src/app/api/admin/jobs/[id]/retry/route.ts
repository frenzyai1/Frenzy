import { json, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { retryJob } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { log } = await adminContext(req);
  const { id } = await params;
  const job = await retryJob(null, id);
  await log("job.retry", "job", id);
  return json({ id: job.id, status: job.status });
});

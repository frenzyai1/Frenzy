import { json, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { cancelJob } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const { log } = await adminContext(req);
  const { id } = await params;
  const job = await cancelJob(null, id);
  await log("job.cancel", "job", id);
  return json({ id: job.id, status: job.status });
});

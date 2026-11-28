import { json, readJson, requireApiUser, route } from "@/lib/api";
import { createJob } from "@/lib/media";
import { getUserJob, listUserJobs } from "@/lib/jobs";

export const GET = route(async (req) => {
  const user = await requireApiUser();
  const sp = new URL(req.url).searchParams;
  return json(
    await listUserJobs(user.id, {
      q: sp.get("q") ?? undefined,
      status: sp.get("status") ?? undefined,
      page: Number(sp.get("page") || 1),
      pageSize: Number(sp.get("pageSize") || 20),
    }),
  );
});

/** Starts an optimization. Free and unlimited — no credits are checked or deducted. */
export const POST = route(async (req) => {
  const user = await requireApiUser();
  const job = await createJob(user.id, (await readJson(req)) as never);
  return json({ job: await getUserJob(user.id, job.id) }, { status: 201 });
});

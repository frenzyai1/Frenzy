import { z } from "zod";
import { json, readJson, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { getQueue, QUEUE_NAMES } from "@/lib/queue";

/** Trigger a maintenance task now (executed by the next available worker). */
export const POST = route(async (req) => {
  const { log } = await adminContext(req);
  const { task } = z.object({ task: z.enum(["retention", "reconcile", "prune"]) }).parse(await readJson(req));
  await getQueue(QUEUE_NAMES.maintenance).add(task, { task }, { attempts: 1 });
  await log("maintenance.run", "task", task);
  return json({ ok: true });
});

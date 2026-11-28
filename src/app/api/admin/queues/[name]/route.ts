import { z } from "zod";
import { ApiError, json, readJson, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { getQueue, QUEUE_NAMES } from "@/lib/queue";

/** Pause/resume a queue. Paused queues keep every accepted job — nothing is dropped. */
export const POST = route<{ params: Promise<{ name: string }> }>(async (req, { params }) => {
  const { log } = await adminContext(req);
  const { name } = await params;
  const queueName = QUEUE_NAMES[name as keyof typeof QUEUE_NAMES];
  if (!queueName) throw new ApiError(404, "not_found", "Unknown queue.");
  const { action } = z.object({ action: z.enum(["pause", "resume"]) }).parse(await readJson(req));
  const q = getQueue(queueName);
  if (action === "pause") await q.pause();
  else await q.resume();
  await log(`queue.${action}`, "queue", name);
  return json({ ok: true, paused: await q.isPaused() });
});

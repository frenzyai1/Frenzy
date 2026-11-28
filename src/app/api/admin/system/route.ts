import { json, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { capacitySnapshot, listWorkers, queueSnapshot } from "@/lib/monitoring";

/** Live queue + worker snapshot for the admin system page (polled). */
export const GET = route(async (req) => {
  await adminContext(req);
  const [workers, queues, capacity] = await Promise.all([listWorkers(), queueSnapshot(), capacitySnapshot()]);
  return json({ workers, queues, capacity, at: new Date().toISOString() });
});

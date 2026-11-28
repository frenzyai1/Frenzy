import type { EventCategory, EventLevel, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

/** Records an operational event for the admin "Errors & events" view. Never throws. */
export async function logEvent(input: {
  level: EventLevel;
  category: EventCategory;
  message: string;
  details?: Prisma.InputJsonValue;
  userId?: string | null;
  jobId?: string | null;
  assetId?: string | null;
}) {
  try {
    await prisma.systemEvent.create({ data: { ...input, message: input.message.slice(0, 2000) } });
  } catch (err) {
    console.error("[events] failed to record event", input.message, (err as Error).message);
  }
}

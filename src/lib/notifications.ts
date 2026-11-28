import { prisma } from "@/lib/db";

export async function notify(userId: string, n: { type: string; title: string; body: string; link?: string }) {
  await prisma.notification.create({ data: { userId, ...n } }).catch((e) => console.error("[notify]", e.message));
}

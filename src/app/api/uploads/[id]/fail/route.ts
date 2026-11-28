import { z } from "zod";
import { json, readJson, requireApiUser, route } from "@/lib/api";
import { failUpload } from "@/lib/media";

export const POST = route<{ params: Promise<{ id: string }> }>(async (req, { params }) => {
  const user = await requireApiUser();
  const { reason } = z.object({ reason: z.string().max(300).default("Upload interrupted") }).parse(await readJson(req));
  await failUpload(user.id, (await params).id, reason);
  return json({ ok: true });
});

import { json, readJson, requireApiUser, route } from "@/lib/api";
import { createUpload } from "@/lib/media";

/** Issues a signed URL so the browser uploads directly to private storage (up to 1 GB). */
export const POST = route(async (req) => {
  const user = await requireApiUser();
  const result = await createUpload(user.id, (await readJson(req)) as never);
  return json(result, { status: 201 });
});

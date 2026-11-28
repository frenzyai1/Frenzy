import { json, requireApiUser, route } from "@/lib/api";
import { BUILT_IN_PROFILES } from "@/lib/video/profiles";

/** Every profile is available to every user. */
export const GET = route(async () => {
  await requireApiUser();
  return json({ profiles: BUILT_IN_PROFILES });
});

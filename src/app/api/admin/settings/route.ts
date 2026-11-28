import { json, readJson, route } from "@/lib/api";
import { adminContext } from "@/lib/admin-api";
import { getSettings, platformSettingsSchema, updateSettings } from "@/lib/settings";

export const GET = route(async (req) => {
  await adminContext(req);
  return json({ settings: await getSettings({ fresh: true }) });
});

export const PUT = route(async (req) => {
  const { admin, log } = await adminContext(req);
  const patch = platformSettingsSchema.partial().parse(await readJson(req));
  const before = await getSettings({ fresh: true });
  const after = await updateSettings(patch, admin.id);
  const changed = Object.fromEntries(
    (Object.keys(patch) as (keyof typeof patch)[]).filter((k) => before[k] !== after[k]).map((k) => [k, { from: before[k], to: after[k] }]),
  );
  if (Object.keys(changed).length) await log("settings.update", "settings", undefined, changed);
  return json({ settings: after });
});

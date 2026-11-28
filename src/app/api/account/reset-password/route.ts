import { ApiError, json, readJson, route } from "@/lib/api";
import { resetPassword } from "@/lib/account";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";

export const POST = route(async (req) => {
  const rl = await rateLimit("reset", getClientIp(req.headers), 20, 15 * 60);
  if (!rl.ok) throw new ApiError(429, "rate_limited", "Too many attempts. Please try again later.");
  await resetPassword((await readJson(req)) as never);
  return json({ ok: true });
});

import { ApiError, json, readJson, route } from "@/lib/api";
import { registerUser } from "@/lib/account";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";

export const POST = route(async (req) => {
  const ip = getClientIp(req.headers);
  const perHour = Number(process.env.REGISTER_RATE_LIMIT_PER_HOUR || 10);
  const rl = await rateLimit("register", ip, perHour, 60 * 60);
  if (!rl.ok) throw new ApiError(429, "rate_limited", "Too many sign-up attempts from this network. Please try again later.");
  const result = await registerUser((await readJson(req)) as never);
  return json({ ok: true, verificationRequired: result.verificationRequired }, { status: 201 });
});

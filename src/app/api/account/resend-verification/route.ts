import { z } from "zod";
import { ApiError, json, readJson, route } from "@/lib/api";
import { resendVerification } from "@/lib/account";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";

export const POST = route(async (req) => {
  const { email } = z.object({ email: z.string() }).parse(await readJson(req));
  const rl = await rateLimit("resend", `${getClientIp(req.headers)}:${email.toLowerCase()}`, 3, 15 * 60);
  if (!rl.ok) throw new ApiError(429, "rate_limited", "Please wait a few minutes before requesting another email.");
  await resendVerification(email);
  return json({ ok: true });
});

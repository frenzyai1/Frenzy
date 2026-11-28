import { z } from "zod";
import { ApiError, json, readJson, route } from "@/lib/api";
import { requestPasswordReset } from "@/lib/account";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";

export const POST = route(async (req) => {
  const { email } = z.object({ email: z.string() }).parse(await readJson(req));
  const rl = await rateLimit("forgot", `${getClientIp(req.headers)}:${email.toLowerCase()}`, 5, 15 * 60);
  if (!rl.ok) throw new ApiError(429, "rate_limited", "Please wait a few minutes before requesting another reset email.");
  await requestPasswordReset(email);
  // Always the same response, whether or not the account exists.
  return json({ ok: true });
});

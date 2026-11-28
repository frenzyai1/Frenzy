import { ApiError, json, readJson, route } from "@/lib/api";
import { registerUser } from "@/lib/account";
import { rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import { stageTimer } from "@/lib/logger";

export const POST = route(async (req) => {
  // Logs only when a stage is slow or fails, naming the stage (never the email or password).
  const trace = stageTimer("register");
  try {
    const ip = getClientIp(req.headers);
    const perHour = Number(process.env.REGISTER_RATE_LIMIT_PER_HOUR || 10);
    const rl = await trace.step("rate_limit", () => rateLimit("register", ip, perHour, 60 * 60));
    if (!rl.ok) {
      throw new ApiError(429, "rate_limited", "Too many sign-up attempts from this network. Please try again later.", undefined, {
        "retry-after": String(rl.retryAfterSec),
      });
    }
    const body = await trace.step("read_body", () => readJson(req));
    const result = await registerUser(body, trace);
    trace.done();
    return json({ ok: true, verificationRequired: result.verificationRequired }, { status: 201 });
  } catch (err) {
    trace.fail(err);
    throw err;
  }
});

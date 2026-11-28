import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getSessionUser, type SessionUser } from "@/lib/session";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { ApiError } from "@/lib/errors";

export { ApiError };

function replacer(_key: string, value: unknown) {
  return typeof value === "bigint" ? Number(value) : value;
}

export function json(data: unknown, init: ResponseInit = {}) {
  return new NextResponse(JSON.stringify(data, replacer), {
    ...init,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...(init.headers ?? {}) },
  });
}

export function errorResponse(err: unknown) {
  if (err instanceof ApiError) {
    return json({ error: { code: err.code, message: err.message, details: err.details } }, { status: err.status, headers: err.headers });
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    return json(
      { error: { code: "validation_error", message: first ? `${first.path.join(".") || "input"}: ${first.message}` : "Invalid input", details: err.issues } },
      { status: 400 },
    );
  }
  console.error("[api] unhandled error", err);
  return json({ error: { code: "internal_error", message: "Something went wrong. Please try again." } }, { status: 500 });
}

type Handler<C> = (req: Request, ctx: C) => Promise<Response>;

/** Wraps a route handler with uniform error handling. */
export function route<C = unknown>(handler: Handler<C>): Handler<C> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      return errorResponse(err);
    }
  };
}

/** Authenticated API user + per-account anti-automation rate limit. */
export async function requireApiUser(opts: { admin?: boolean } = {}): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) throw new ApiError(401, "unauthorized", "Please sign in to continue.");
  if (opts.admin && user.role !== "ADMIN") throw new ApiError(403, "forbidden", "Administrator access required.");
  const settings = await getSettings();
  const rl = await rateLimit("api", user.id, settings.apiRateLimitPerMinute, 60);
  if (!rl.ok) {
    throw new ApiError(
      429,
      "rate_limited",
      `Too many requests. This anti-automation safeguard applies to every account equally — retry in ${rl.retryAfterSec}s.`,
      undefined,
      { "retry-after": String(rl.retryAfterSec) },
    );
  }
  return user;
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON.");
  }
}

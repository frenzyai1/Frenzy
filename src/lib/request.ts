const IP_PATTERN = /^[0-9a-fA-F.:]{2,45}$/;

function trustedProxyHops(): number {
  const n = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

/**
 * Client IP for rate limiting.
 *
 * X-Forwarded-For is a list the *client* can pre-fill; each trusted reverse proxy appends the
 * address it saw. The trustworthy entry is therefore the TRUSTED_PROXY_HOPS-th one counted from
 * the right (default 1 = one proxy such as nginx, Caddy, Traefik or a cloud load balancer).
 * Taking the left-most entry, as before, let anyone bypass per-IP limits by sending a fake header.
 * TRUSTED_PROXY_HOPS=0 ignores X-Forwarded-For entirely.
 */
export function getClientIp(headers: Headers): string {
  const hops = trustedProxyHops();
  const forwarded = hops > 0 ? headers.get("x-forwarded-for") : null;
  let candidate: string | undefined;
  if (forwarded) {
    const chain = forwarded.split(",").map((part) => part.trim()).filter(Boolean);
    candidate = chain[Math.max(0, chain.length - hops)];
  }
  candidate ??= headers.get("x-real-ip")?.trim();
  return candidate && IP_PATTERN.test(candidate) ? candidate : "unknown";
}

import { afterEach, describe, expect, it } from "vitest";
import { getClientIp } from "@/lib/request";

describe("client IP for rate limiting", () => {
  const h = (init: Record<string, string>) => new Headers(init);
  afterEach(() => {
    delete process.env.TRUSTED_PROXY_HOPS;
  });

  it("uses the address appended by the trusted proxy, not the client-supplied one", () => {
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))).toBe("203.0.113.7");
  });
  it("supports several trusted proxies", () => {
    process.env.TRUSTED_PROXY_HOPS = "2";
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6, 203.0.113.7, 10.0.0.2" }))).toBe("203.0.113.7");
  });
  it("can ignore X-Forwarded-For entirely", () => {
    process.env.TRUSTED_PROXY_HOPS = "0";
    expect(getClientIp(h({ "x-forwarded-for": "6.6.6.6", "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
  });
  it("rejects values that are not IP addresses", () => {
    expect(getClientIp(h({ "x-forwarded-for": "rl:*:evil" }))).toBe("unknown");
    expect(getClientIp(h({}))).toBe("unknown");
  });
});

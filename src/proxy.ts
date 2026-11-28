import { NextResponse, type NextRequest } from "next/server";

/**
 * Cheap edge guard: bounce visitors without a session cookie away from private areas.
 * Real authorization (session validity, disabled accounts, admin role) is enforced
 * server-side in layouts and API routes.
 */
export function proxy(req: NextRequest) {
  const hasSession = req.cookies
    .getAll()
    .some((c) => c.name.startsWith("authjs.session-token") || c.name.startsWith("__Secure-authjs.session-token"));
  if (!hasSession) {
    const url = new URL("/login", req.url);
    url.searchParams.set("callbackUrl", req.nextUrl.pathname + req.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ["/dashboard/:path*", "/admin/:path*"] };

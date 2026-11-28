import Link from "next/link";
import { Logo, FreeForeverBadge } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";

export function SiteHeader({ signedIn }: { signedIn?: boolean }) {
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-ink/75 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="hidden md:block">
            <FreeForeverBadge />
          </span>
        </div>
        <nav className="flex items-center gap-1 sm:gap-2">
          <Link href="/#features" className="hidden rounded-lg px-3 py-2 text-sm text-silver-dim hover:text-silver-bright sm:block">
            Features
          </Link>
          <a href="/status" className="hidden rounded-lg px-3 py-2 text-sm text-silver-dim hover:text-silver-bright sm:block">
            Status
          </a>
          {signedIn ? (
            <ButtonLink href="/dashboard" size="sm">
              Dashboard
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm" className="px-2 sm:px-3">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Start free
              </ButtonLink>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

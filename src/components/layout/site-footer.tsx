import Link from "next/link";
import { Logo } from "@/components/brand/logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-line/70 bg-night">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-2">
          <Logo />
          <p className="text-sm text-silver-dim">Your Quality. Preserved. — Free forever. No credits. No subscriptions. No paywalls.</p>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-silver-dim">
          <a href="/status" className="hover:text-silver-bright">System status</a>
          <Link href="/#fair-use" className="hover:text-silver-bright">Capacity &amp; safeguards</Link>
          <a href="/login" className="hover:text-silver-bright">Sign in</a>
          <span className="text-silver-mute">© {new Date().getFullYear()} FRENZY METHOD</span>
        </div>
      </div>
    </footer>
  );
}

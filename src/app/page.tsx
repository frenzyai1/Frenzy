import {
  Activity,
  ArrowRight,
  Film,
  Gauge,
  Layers,
  LockKeyhole,
  ScanSearch,
  ShieldCheck,
  Sparkles,
  SplitSquareHorizontal,
  Infinity as InfinityIcon,
} from "lucide-react";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { FreeForeverBadge } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { getSessionUser } from "@/lib/session";

const features = [
  {
    icon: ShieldCheck,
    title: "Quality Preservation",
    body: "Keeps your source resolution and frame rate, remuxes when the stream is already TikTok-compatible, and only re-encodes at near-lossless settings when it must.",
  },
  {
    icon: Film,
    title: "TikTok-ready profiles",
    body: "TikTok Standard, High Quality, Quality Preservation and a fully Custom profile — every one available to every user.",
  },
  {
    icon: ScanSearch,
    title: "FFprobe analyzer",
    body: "Inspect codec, resolution, frame rate, bitrate, color, audio and rotation, then get a TikTok readiness score with concrete fixes.",
  },
  {
    icon: SplitSquareHorizontal,
    title: "Before / after",
    body: "Compare original and optimized output side by side with synced playback and a full metadata diff.",
  },
  {
    icon: Gauge,
    title: "Real FFmpeg engine",
    body: "Dedicated FFmpeg workers with live progress, automatic retries for recoverable errors and horizontal scaling.",
  },
  {
    icon: LockKeyhole,
    title: "Private storage",
    body: "Files live in private S3-compatible storage. Uploads and downloads use short-lived signed URLs — never public links.",
  },
];

const steps = [
  { n: "01", title: "Upload", body: "Drag and drop MP4 or MOV files up to 1 GB each, straight to secure storage." },
  { n: "02", title: "Analyze", body: "FFprobe inspects every stream and scores TikTok readiness." },
  { n: "03", title: "Optimize", body: "Pick a profile and our FFmpeg workers process it with live progress." },
  { n: "04", title: "Download", body: "Compare before/after, then download your optimized video." },
];

export default async function Home() {
  const user = await getSessionUser().catch(() => null);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader signedIn={!!user} />
      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="grid-bg pointer-events-none absolute inset-0" />
          <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-volt/20 blur-[120px]" />
          <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-24">
            <div className="animate-fade-up flex justify-center">
              <FreeForeverBadge />
            </div>
            <h1 className="animate-fade-up mt-6 font-display text-4xl font-bold leading-[1.05] tracking-tight text-chrome [animation-delay:80ms] sm:text-6xl md:text-7xl">
              FRENZY METHOD
            </h1>
            <p className="animate-fade-up mt-4 font-display text-xl font-medium text-volt-gradient [animation-delay:160ms] sm:text-2xl">
              Your Quality. Preserved.
            </p>
            <p className="animate-fade-up mx-auto mt-6 max-w-2xl text-base text-silver-dim [animation-delay:240ms] sm:text-lg">
              The TikTok video quality optimizer that&apos;s 100% free and unlimited for every account. Analyze, optimize and
              download MP4 &amp; MOV videos with real FFmpeg processing.
            </p>
            <div className="animate-fade-up mt-9 flex flex-col items-center justify-center gap-3 [animation-delay:320ms] sm:flex-row">
              <ButtonLink href={user ? "/dashboard/optimizer" : "/register"} size="lg" className="w-full sm:w-auto">
                {user ? "Open optimizer" : "Start optimizing — free"} <ArrowRight className="size-4" />
              </ButtonLink>
              <ButtonLink href="#features" variant="secondary" size="lg" className="w-full sm:w-auto">
                See how it works
              </ButtonLink>
            </div>
            <div className="animate-fade-up mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-3 text-left [animation-delay:400ms] sm:grid-cols-4">
              {[
                ["No credits", "Ever"],
                ["No subscriptions", "Ever"],
                ["Up to 1 GB", "per file"],
                ["Unlimited", "videos per account"],
              ].map(([a, b]) => (
                <div key={a} className="panel px-4 py-3">
                  <p className="font-display text-sm font-semibold text-silver-bright">{a}</p>
                  <p className="text-xs text-silver-dim">{b}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-volt-bright">Everything included</p>
            <h2 className="mt-3 font-display text-3xl font-bold text-silver-bright sm:text-4xl">Every feature. Every user. Free.</h2>
            <p className="mt-3 text-silver-dim">There are no tiers. Nothing is locked. Every optimization profile is available the moment you sign up.</p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="panel group p-6 transition-all duration-300 hover:-translate-y-0.5 hover:border-volt/40 hover:shadow-[0_20px_60px_-30px_rgba(31,139,255,0.6)]">
                <div className="grid size-10 place-items-center rounded-xl border border-volt/30 bg-volt/10 text-volt-bright transition-colors group-hover:bg-volt/20">
                  <f.icon className="size-5" />
                </div>
                <h3 className="mt-4 font-display font-semibold text-silver-bright">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-silver-dim">{f.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Steps */}
        <section className="border-y border-line/70 bg-night">
          <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
            <h2 className="text-center font-display text-3xl font-bold text-silver-bright">Four steps. Zero cost.</h2>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {steps.map((s) => (
                <div key={s.n} className="panel p-6">
                  <p className="font-display text-3xl font-bold text-volt-gradient">{s.n}</p>
                  <h3 className="mt-3 font-display font-semibold text-silver-bright">{s.title}</h3>
                  <p className="mt-1.5 text-sm text-silver-dim">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Honest capacity */}
        <section id="fair-use" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6">
          <div className="grid gap-8 lg:grid-cols-2 lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-volt-bright">Honest by design</p>
              <h2 className="mt-3 font-display text-3xl font-bold text-silver-bright">Unlimited usage. Transparent capacity.</h2>
              <p className="mt-4 text-silver-dim">
                Your account has no video quotas, no daily caps and no credit meter. What isn&apos;t infinite is hardware: FFmpeg
                workers process jobs in order. When demand is high your job waits in the queue — it is never dropped — and you
                can always see its position and live status.
              </p>
              <ButtonLink href="/status" variant="outline" className="mt-6">
                <Activity className="size-4" /> View live system status
              </ButtonLink>
            </div>
            <div className="grid gap-3">
              {[
                { icon: InfinityIcon, t: "Unlimited per account", d: "Upload, analyze, optimize and download as many videos as you want." },
                { icon: Layers, t: "Fair queue", d: "Jobs are processed in order by dedicated workers that scale horizontally." },
                { icon: ShieldCheck, t: "Same safeguards for everyone", d: "1 GB per file, a limit on simultaneous uploads, and abuse protection. They apply to all users equally and never depend on payment." },
                { icon: Sparkles, t: "Clear retention", d: "Files are kept for a published retention period, and you can delete them yourself at any time." },
              ].map((i) => (
                <div key={i.t} className="panel flex gap-4 p-5">
                  <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-volt/30 bg-volt/10 text-volt-bright">
                    <i.icon className="size-5" />
                  </div>
                  <div>
                    <p className="font-display font-semibold text-silver-bright">{i.t}</p>
                    <p className="mt-1 text-sm text-silver-dim">{i.d}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
          <div className="panel relative overflow-hidden px-6 py-14 text-center">
            <div className="pointer-events-none absolute inset-x-0 -bottom-32 mx-auto h-64 w-[600px] rounded-full bg-volt/25 blur-[100px]" />
            <h2 className="relative font-display text-3xl font-bold text-chrome sm:text-4xl">FRENZY METHOD — FREE FOREVER.</h2>
            <p className="relative mt-3 text-silver-dim">No credits. No subscriptions. No paywalls. Unlimited video optimization for everyone.</p>
            <ButtonLink href={user ? "/dashboard" : "/register"} size="lg" className="relative mt-8">
              {user ? "Go to dashboard" : "Create your free account"} <ArrowRight className="size-4" />
            </ButtonLink>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

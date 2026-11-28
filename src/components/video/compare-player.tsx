"use client";

import { useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Side-by-side before/after players with synchronized play, pause and seek. */
export function ComparePlayer({ beforeUrl, afterUrl, beforePoster, afterPoster }: { beforeUrl: string; afterUrl: string; beforePoster?: string | null; afterPoster?: string | null }) {
  const a = useRef<HTMLVideoElement>(null);
  const b = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const both = (fn: (v: HTMLVideoElement) => void) => [a.current, b.current].forEach((v) => v && fn(v));
  const toggle = async () => {
    if (playing) {
      both((v) => v.pause());
      setPlaying(false);
    } else {
      const t = a.current?.currentTime ?? 0;
      both((v) => (v.currentTime = t));
      await Promise.allSettled([a.current?.play(), b.current?.play()]);
      setPlaying(true);
    }
  };
  const restart = () => both((v) => (v.currentTime = 0));

  return (
    <div data-testid="compare-player">
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        {[
          { ref: a, src: beforeUrl, poster: beforePoster, label: "Before", tone: "text-silver" },
          { ref: b, src: afterUrl, poster: afterPoster, label: "After", tone: "text-volt-bright" },
        ].map((v) => (
          <div key={v.label} className="overflow-hidden rounded-xl border border-line bg-black">
            <div className={`border-b border-line bg-panel-2 px-3 py-1.5 text-center text-[11px] font-semibold uppercase tracking-[0.2em] ${v.tone}`}>{v.label}</div>
            <video
              ref={v.ref}
              src={v.src}
              poster={v.poster ?? undefined}
              muted={v.label === "Before"}
              playsInline
              preload="metadata"
              onEnded={() => setPlaying(false)}
              onSeeked={(e) => {
                if (v.label === "Before" && b.current && Math.abs(b.current.currentTime - e.currentTarget.currentTime) > 0.2) b.current.currentTime = e.currentTarget.currentTime;
              }}
              controls
              className="aspect-[9/16] w-full bg-black object-contain"
            />
          </div>
        ))}
      </div>
      <div className="mt-4 flex justify-center gap-2">
        <Button variant="secondary" onClick={toggle}>
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />} {playing ? "Pause both" : "Play both in sync"}
        </Button>
        <Button variant="ghost" onClick={restart} aria-label="Restart">
          <RotateCcw className="size-4" />
        </Button>
      </div>
    </div>
  );
}

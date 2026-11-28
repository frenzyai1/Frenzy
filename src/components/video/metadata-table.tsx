import type { MetadataDTO } from "@/lib/serializers";
import { cn, formatBitrate, formatBytes, formatDuration } from "@/lib/utils";

type Row = { label: string; get: (m: MetadataDTO) => string };

export const METADATA_ROWS: Row[] = [
  { label: "Resolution", get: (m) => (m.displayWidth && m.displayHeight ? `${m.displayWidth}×${m.displayHeight}` : "—") },
  { label: "Duration", get: (m) => formatDuration(m.durationSec) },
  { label: "Frame rate", get: (m) => (m.fps ? `${Number(m.fps.toFixed(3))} fps` : "—") },
  { label: "Video codec", get: (m) => [m.videoCodec?.toUpperCase(), m.videoProfile].filter(Boolean).join(" · ") || "—" },
  { label: "Video bitrate", get: (m) => formatBitrate(m.videoBitrate ?? m.overallBitrate) },
  { label: "Pixel format", get: (m) => (m.pixelFormat ? `${m.pixelFormat}${m.bitDepth ? ` (${m.bitDepth}-bit)` : ""}` : "—") },
  { label: "Color", get: (m) => [m.colorPrimaries, m.colorTransfer].filter(Boolean).join(" / ") || "unspecified" },
  { label: "Rotation", get: (m) => `${m.rotation ?? 0}°` },
  { label: "Audio", get: (m) => (m.hasAudio ? [m.audioCodec?.toUpperCase(), m.audioSampleRate ? `${m.audioSampleRate / 1000} kHz` : null, m.audioChannels ? `${m.audioChannels} ch` : null].filter(Boolean).join(" · ") : "None") },
  { label: "Audio bitrate", get: (m) => (m.hasAudio ? formatBitrate(m.audioBitrate) : "—") },
  { label: "Container", get: (m) => m.container ?? "—" },
  { label: "Fast start", get: (m) => (m.isFaststart === null || m.isFaststart === undefined ? "—" : m.isFaststart ? "Yes" : "No") },
];

export function MetadataTable({ metadata, sizeBytes, dense }: { metadata: MetadataDTO; sizeBytes?: number; dense?: boolean }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6", dense ? "sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2" : "sm:grid-cols-2")} data-testid="metadata-table">
      {sizeBytes !== undefined && (
        <div className="flex justify-between gap-3 border-b border-line/60 py-2 text-sm">
          <dt className="text-silver-dim">File size</dt>
          <dd className="text-right font-medium text-silver-bright">{formatBytes(sizeBytes)}</dd>
        </div>
      )}
      {METADATA_ROWS.map((r) => (
        <div key={r.label} className="flex justify-between gap-3 border-b border-line/60 py-2 text-sm">
          <dt className="shrink-0 text-silver-dim">{r.label}</dt>
          <dd className="min-w-0 break-words text-right font-medium text-silver-bright">{r.get(metadata)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MetadataDiff({ before, after, beforeSize, afterSize }: { before: MetadataDTO; after: MetadataDTO; beforeSize: number; afterSize: number }) {
  const rows = [{ label: "File size", a: formatBytes(beforeSize), b: formatBytes(afterSize) }, ...METADATA_ROWS.map((r) => ({ label: r.label, a: r.get(before), b: r.get(after) }))];
  return (
    <div className="overflow-x-auto rounded-xl border border-line" data-testid="metadata-diff">
      <table className="w-full min-w-[480px] text-sm">
        <thead>
          <tr className="border-b border-line bg-panel-2 text-left text-xs uppercase tracking-wider text-silver-mute">
            <th className="px-4 py-2.5 font-medium">Property</th>
            <th className="px-4 py-2.5 font-medium">Original</th>
            <th className="px-4 py-2.5 font-medium">Optimized</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-line/60 last:border-0">
              <td className="px-4 py-2.5 text-silver-dim">{r.label}</td>
              <td className="px-4 py-2.5 text-silver">{r.a}</td>
              <td className={cn("px-4 py-2.5 font-medium", r.a !== r.b ? "text-volt-bright" : "text-silver")}>{r.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Magic-byte validation for uploads. The browser-supplied MIME type and file extension are
 * never trusted on their own — the first bytes must form an ISO-BMFF / QuickTime atom.
 */
const QT_LEGACY_ATOMS = new Set(["moov", "mdat", "wide", "free", "skip", "pnot", "uuid"]);

export type ContainerKind = "mp4" | "mov";

export function detectContainer(head: Uint8Array): ContainerKind | null {
  if (head.length < 12) return null;
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const size = view.getUint32(0);
  const type = String.fromCharCode(head[4]!, head[5]!, head[6]!, head[7]!);
  // size 0 = "to end of file", 1 = 64-bit size follows; otherwise it must at least cover the header.
  if (size !== 0 && size !== 1 && size < 8) return null;
  if (type === "ftyp") {
    const brand = String.fromCharCode(head[8]!, head[9]!, head[10]!, head[11]!);
    if (!/^[\x20-\x7e]{4}$/.test(brand)) return null;
    return brand === "qt  " ? "mov" : "mp4";
  }
  if (QT_LEGACY_ATOMS.has(type)) return "mov";
  return null;
}

export const ALLOWED_EXTENSIONS = ["mp4", "mov", "m4v"] as const;
export const ALLOWED_MIME_TYPES = ["video/mp4", "video/quicktime", "video/x-m4v"] as const;

export function extensionOf(filename: string): string {
  const m = /\.([a-z0-9]{1,8})$/i.exec(filename.trim());
  return m ? m[1]!.toLowerCase() : "";
}

export function isAllowedUpload(filename: string, contentType: string): boolean {
  const ext = extensionOf(filename);
  const type = contentType.toLowerCase().split(";")[0]!.trim();
  return (ALLOWED_EXTENSIONS as readonly string[]).includes(ext) && (ALLOWED_MIME_TYPES as readonly string[]).includes(type);
}

/** Canonical content type stored for an upload, derived from the extension, never from the client. */
export function canonicalContentType(filename: string): string {
  return extensionOf(filename) === "mov" ? "video/quicktime" : "video/mp4";
}

export function sanitizeFilename(name: string): string {
  const base = name.replace(/^.*[\\/]/, "").normalize("NFKC");
  const cleaned = base.replace(/[\u0000-\u001f\u007f"<>|:*?\\/]+/g, "_").replace(/\s+/g, " ").trim();
  return (cleaned || "video").slice(0, 180);
}

/**
 * Walks top-level atoms using a random-access reader and reports whether `moov`
 * precedes `mdat` ("fast start" — TikTok/web players can begin playback immediately).
 */
export async function scanFaststart(read: (offset: number, length: number) => Promise<Uint8Array>, fileSize: number): Promise<boolean | null> {
  let offset = 0;
  for (let i = 0; i < 64 && offset + 8 <= fileSize; i++) {
    const head = await read(offset, 16);
    if (head.length < 8) return null;
    const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
    let size = view.getUint32(0);
    const type = String.fromCharCode(head[4]!, head[5]!, head[6]!, head[7]!);
    if (type === "moov") return true;
    if (type === "mdat") return false;
    if (size === 1) {
      if (head.length < 16) return null;
      size = Number(view.getBigUint64(8));
    } else if (size === 0) {
      return null;
    }
    if (size < 8) return null;
    offset += size;
  }
  return null;
}

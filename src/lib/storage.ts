import fs from "node:fs";
import { pipeline } from "node:stream/promises";
import type { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Upload } from "@aws-sdk/lib-storage";

/**
 * Private S3-compatible storage (AWS S3, Cloudflare R2, MinIO, Backblaze B2, Wasabi...).
 * Objects are never public: browsers only receive short-lived signed URLs.
 *
 * Layout (original and processed files are kept under separate prefixes):
 *   originals/<userId>/<assetId>/source.<ext>
 *   processed/<userId>/<assetId>/optimized.mp4
 *   thumbnails/<userId>/<assetId>.jpg
 */

const globalForS3 = globalThis as unknown as { s3?: S3Client; s3Public?: S3Client };

function config(endpoint: string | undefined): S3ClientConfig {
  return {
    region: process.env.S3_REGION || "us-east-1",
    endpoint: endpoint || undefined,
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? "false") === "true",
    credentials:
      process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
        ? { accessKeyId: process.env.S3_ACCESS_KEY_ID, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY }
        : undefined,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  };
}

/** Client used by servers/workers (may use an internal hostname, e.g. http://minio:9000). */
export function s3(): S3Client {
  return (globalForS3.s3 ??= new S3Client(config(process.env.S3_ENDPOINT)));
}

/** Client used only to sign URLs handed to browsers (public hostname). */
function s3Public(): S3Client {
  return (globalForS3.s3Public ??= new S3Client(config(process.env.S3_PUBLIC_ENDPOINT || process.env.S3_ENDPOINT)));
}

export const bucket = () => process.env.S3_BUCKET || "frenzy-videos";

export const keys = {
  original: (userId: string, assetId: string, ext: string) => `originals/${userId}/${assetId}/source.${ext}`,
  processed: (userId: string, assetId: string) => `processed/${userId}/${assetId}/optimized.mp4`,
  thumbnail: (userId: string, assetId: string) => `thumbnails/${userId}/${assetId}.jpg`,
  userPrefixes: (userId: string) => [`originals/${userId}/`, `processed/${userId}/`, `thumbnails/${userId}/`],
};

const UPLOAD_URL_TTL = 3 * 60 * 60; // 3h — enough for a 1 GB upload on a slow connection
const DOWNLOAD_URL_TTL = 15 * 60;

export async function presignUpload(key: string, contentType: string, sizeBytes: number) {
  const command = new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: sizeBytes });
  const url = await getSignedUrl(s3Public(), command, {
    expiresIn: UPLOAD_URL_TTL,
    signableHeaders: new Set(["content-type"]),
  });
  return { url, method: "PUT" as const, headers: { "Content-Type": contentType }, expiresIn: UPLOAD_URL_TTL };
}

function contentDisposition(kind: "inline" | "attachment", filename: string) {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

export async function presignDownload(key: string, filename: string, opts: { inline?: boolean; contentType?: string; internal?: boolean } = {}) {
  const command = new GetObjectCommand({
    Bucket: bucket(),
    Key: key,
    ResponseContentDisposition: contentDisposition(opts.inline ? "inline" : "attachment", filename),
    ResponseContentType: opts.contentType,
  });
  return getSignedUrl(opts.internal ? s3() : s3Public(), command, { expiresIn: DOWNLOAD_URL_TTL });
}

/** Internal signed URL that ffprobe/ffmpeg can read directly (no download needed). */
export async function presignInternalRead(key: string, expiresIn = 3600) {
  return getSignedUrl(s3(), new GetObjectCommand({ Bucket: bucket(), Key: key }), { expiresIn });
}

export async function headObject(key: string): Promise<{ size: number; contentType?: string } | null> {
  try {
    const res = await s3().send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: Number(res.ContentLength ?? 0), contentType: res.ContentType };
  } catch (err) {
    const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || (err as Error).name === "NotFound") return null;
    throw err;
  }
}

export async function readRange(key: string, start: number, length: number): Promise<Uint8Array> {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: `bytes=${start}-${start + length - 1}` }));
  return res.Body ? new Uint8Array(await res.Body.transformToByteArray()) : new Uint8Array();
}

export async function downloadToFile(key: string, path: string) {
  const res = await s3().send(new GetObjectCommand({ Bucket: bucket(), Key: key }));
  if (!res.Body) throw new Error(`Empty body for ${key}`);
  await pipeline(res.Body as Readable, fs.createWriteStream(path));
}

export async function uploadFile(path: string, key: string, contentType: string) {
  const upload = new Upload({
    client: s3(),
    params: { Bucket: bucket(), Key: key, Body: fs.createReadStream(path), ContentType: contentType },
    queueSize: 4,
    partSize: 16 * 1024 * 1024,
  });
  await upload.done();
}

export async function putBuffer(key: string, body: Uint8Array, contentType: string) {
  await s3().send(new PutObjectCommand({ Bucket: bucket(), Key: key, Body: body, ContentType: contentType }));
}

export async function deleteObject(key: string | null | undefined) {
  if (!key) return;
  await s3().send(new DeleteObjectCommand({ Bucket: bucket(), Key: key }));
}

export async function deletePrefix(prefix: string): Promise<number> {
  let token: string | undefined;
  let deleted = 0;
  do {
    const list = await s3().send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
    const objects = (list.Contents ?? []).map((o) => ({ Key: o.Key! }));
    if (objects.length) {
      await s3().send(new DeleteObjectsCommand({ Bucket: bucket(), Delete: { Objects: objects, Quiet: true } }));
      deleted += objects.length;
    }
    token = list.IsTruncated ? list.NextContinuationToken : undefined;
  } while (token);
  return deleted;
}

export async function storageHealthy(): Promise<boolean> {
  try {
    await s3().send(new ListObjectsV2Command({ Bucket: bucket(), MaxKeys: 1 }));
    return true;
  } catch {
    return false;
  }
}

/** Creates the private bucket if needed and allows browsers on APP_URL to PUT/GET via signed URLs. */
export async function ensureBucket(allowedOrigins: string[]) {
  const { CreateBucketCommand, HeadBucketCommand, PutBucketCorsCommand, PutPublicAccessBlockCommand } = await import("@aws-sdk/client-s3");
  const client = s3();
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket() }));
  } catch {
    await client.send(new CreateBucketCommand({ Bucket: bucket() }));
  }
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket(),
      CORSConfiguration: {
        CORSRules: [
          {
            AllowedOrigins: allowedOrigins,
            AllowedMethods: ["PUT", "GET", "HEAD"],
            AllowedHeaders: ["*"],
            ExposeHeaders: ["ETag", "Content-Length", "Content-Range", "Accept-Ranges"],
            MaxAgeSeconds: 3600,
          },
        ],
      },
    }),
  );
  // Best effort: not every S3-compatible provider implements this API.
  await client
    .send(
      new PutPublicAccessBlockCommand({
        Bucket: bucket(),
        PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: true, RestrictPublicBuckets: true },
      }),
    )
    .catch(() => undefined);
}

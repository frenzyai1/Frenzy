import { bucket, ensureBucket } from "@/lib/storage";
import { env } from "@/lib/env";

const origins = [env.appUrl, ...(process.env.S3_CORS_EXTRA_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean)];

ensureBucket(origins)
  .then(() => console.log(`Bucket "${bucket()}" ready (private, CORS for ${origins.join(", ")}).`))
  .catch((err) => {
    console.error("Storage setup failed:", err.message);
    process.exit(1);
  });

import { defineConfig } from "vitest/config";
import path from "node:path";

const TEST_DB = process.env.TEST_DATABASE_URL || "postgresql://frenzy:frenzy@localhost:5432/frenzy_test?schema=public";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    testTimeout: 180_000,
    hookTimeout: 180_000,
    fileParallelism: false,
    globalSetup: ["tests/global-setup.ts"],
    env: {
      NODE_ENV: "test",
      DATABASE_URL: TEST_DB,
      REDIS_URL: process.env.TEST_REDIS_URL || "redis://localhost:6379/15",
      MAIL_TRANSPORT: "file",
      MAIL_FILE_DIR: path.resolve(import.meta.dirname, "tmp/test-mail"),
      AUTH_REQUIRE_EMAIL_VERIFICATION: "true",
      ADMIN_EMAILS: "boss@frenzy.test",
      APP_URL: "http://localhost:3000",
      S3_ENDPOINT: process.env.TEST_S3_ENDPOINT || "http://127.0.0.1:9000",
      S3_REGION: "us-east-1",
      S3_BUCKET: "frenzy-test",
      S3_ACCESS_KEY_ID: "test",
      S3_SECRET_ACCESS_KEY: "test",
      S3_FORCE_PATH_STYLE: "true",
      WORKER_TMP_DIR: path.resolve(import.meta.dirname, "tmp/worker"),
    },
  },
});

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function tmpRoot() {
  return process.env.WORKER_TMP_DIR || path.join(os.tmpdir(), "frenzy-worker");
}

export async function makeWorkDir(prefix: string) {
  const root = tmpRoot();
  await fs.mkdir(root, { recursive: true });
  return fs.mkdtemp(path.join(root, `${prefix}-`));
}

export async function freeDiskBytes(dir = tmpRoot()): Promise<number> {
  await fs.mkdir(dir, { recursive: true });
  const s = await fs.statfs(dir);
  return Number(s.bavail) * Number(s.bsize);
}

/** Removes leftovers from crashed jobs. */
export async function cleanupTmpDir(maxAgeMs = 12 * 3600 * 1000): Promise<number> {
  const root = tmpRoot();
  let removed = 0;
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const e of entries) {
    const p = path.join(root, e.name);
    const st = await fs.stat(p).catch(() => null);
    if (st && Date.now() - st.mtimeMs > maxAgeMs) {
      await fs.rm(p, { recursive: true, force: true });
      removed++;
    }
  }
  return removed;
}

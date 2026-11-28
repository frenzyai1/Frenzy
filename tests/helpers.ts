import fs from "node:fs";
import path from "node:path";

export function readOutbox(): { to: string; subject: string; text: string }[] {
  const file = path.join(process.env.MAIL_FILE_DIR!, "outbox.jsonl");
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
}

export function lastLinkFor(email: string, kind: "verify-email" | "reset-password") {
  const mail = readOutbox().reverse().find((m) => m.to === email && m.text.includes(`/${kind}?`));
  if (!mail) throw new Error(`No ${kind} mail for ${email}`);
  const url = new URL(mail.text.match(/https?:\/\/\S+/)![0]);
  return { email: url.searchParams.get("email")!, token: url.searchParams.get("token")! };
}

export function uniqueEmail(prefix = "user") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@frenzy.test`;
}

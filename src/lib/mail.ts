import fs from "node:fs/promises";
import path from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/lib/env";
import { withTimeout } from "@/lib/timeout";

interface Mail {
  to: string;
  subject: string;
  text: string;
  html: string;
}

let transporter: Transporter | null = null;

function transportMode(): "smtp" | "console" | "file" {
  const m = process.env.MAIL_TRANSPORT?.toLowerCase();
  if (m === "file" || m === "console" || m === "smtp") return m;
  return process.env.SMTP_HOST ? "smtp" : "console";
}

function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: (process.env.SMTP_SECURE ?? "false") === "true",
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
      // Nodemailer defaults are 2 min (connect) and 10 min (socket idle) — far longer than any
      // HTTP request should wait. Fail within seconds and let the caller decide what to do.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
      dnsTimeout: 10_000,
    });
  }
  return transporter;
}

export async function sendMail(mail: Mail) {
  const mode = transportMode();
  if (mode === "smtp") {
    await withTimeout(getTransporter().sendMail({ from: process.env.MAIL_FROM || "FRENZY METHOD <no-reply@localhost>", ...mail }), 30_000, "SMTP send");
    return;
  }
  if (mode === "file") {
    const dir = process.env.MAIL_FILE_DIR || ".mail";
    await fs.mkdir(dir, { recursive: true });
    await fs.appendFile(path.join(dir, "outbox.jsonl"), JSON.stringify({ ...mail, at: new Date().toISOString() }) + "\n");
    return;
  }
  console.info(`\n[mail] (SMTP not configured — printing instead)\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
}

function layout(title: string, body: string, cta: { label: string; url: string }) {
  return `<!doctype html><html><body style="margin:0;background:#000;font-family:Inter,Segoe UI,Arial,sans-serif;color:#c7cfda">
<div style="max-width:520px;margin:0 auto;padding:40px 24px">
<p style="letter-spacing:4px;font-weight:700;color:#eef2f7;margin:0 0 4px">FRENZY <span style="color:#1f8bff">METHOD</span></p>
<p style="color:#4aa8ff;font-size:12px;letter-spacing:3px;margin:0 0 32px">FREE FOREVER</p>
<h1 style="color:#eef2f7;font-size:22px;margin:0 0 16px">${title}</h1>
<p style="line-height:1.6;margin:0 0 28px">${body}</p>
<a href="${cta.url}" style="display:inline-block;background:#1f8bff;color:#fff;text-decoration:none;padding:12px 22px;border-radius:12px;font-weight:600">${cta.label}</a>
<p style="font-size:12px;color:#5b6578;margin-top:32px;word-break:break-all">If the button doesn't work, open: ${cta.url}</p>
</div></body></html>`;
}

export async function sendVerificationEmail(email: string, token: string) {
  const url = `${env.appUrl}/verify-email?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: "Verify your FRENZY METHOD account",
    text: `Welcome to FRENZY METHOD — free forever.\n\nVerify your email address (link valid for 24 hours):\n${url}\n`,
    html: layout("Verify your email", "Welcome to FRENZY METHOD. Confirm your email address to start optimizing videos — free and unlimited. This link is valid for 24 hours.", { label: "Verify email", url }),
  });
}

export async function sendPasswordResetEmail(email: string, token: string) {
  const url = `${env.appUrl}/reset-password?email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: "Reset your FRENZY METHOD password",
    text: `Someone requested a password reset for your FRENZY METHOD account.\n\nReset it here (valid for 1 hour):\n${url}\n\nIf this wasn't you, you can ignore this email.`,
    html: layout("Reset your password", "We received a request to reset your password. This link is valid for 1 hour. If you didn't request it, you can safely ignore this email.", { label: "Reset password", url }),
  });
}

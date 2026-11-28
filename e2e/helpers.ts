import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

const OUTBOX = path.resolve(process.env.E2E_MAIL_FILE || "tmp/dev-mail/outbox.jsonl");

export function uniqueEmail(prefix = "e2e") {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@frenzy.test`;
}

export async function verificationLink(email: string): Promise<string> {
  for (let i = 0; i < 40; i++) {
    if (fs.existsSync(OUTBOX)) {
      const mails = fs.readFileSync(OUTBOX, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l));
      const mail = mails.reverse().find((m: { to: string; text: string }) => m.to === email && m.text.includes("/verify-email?"));
      if (mail) return mail.text.match(/https?:\/\/\S+/)[0];
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No verification email for ${email}`);
}

/** Registers for free, verifies the email via the emailed link and signs in. */
export async function registerAndLogin(page: Page, email = uniqueEmail(), password = "frenzy1234", name = "E2E Creator") {
  await page.goto("/register");
  await page.fill("#name", name);
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await expect(page.getByTestId("verify-sent")).toBeVisible();
  const link = new URL(await verificationLink(email));
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId("verify-ok")).toBeVisible();
  await login(page, email, password);
  return { email, password };
}

export async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard");
}

/** No paywall / billing UI anywhere. */
export async function expectNoPaywall(page: Page) {
  const text = (await page.locator("body").innerText()).toLowerCase();
  for (const banned of ["buy credits", "credit balance", "credits left", "upgrade plan", "upgrade now", "upgrade to", "premium plan", "plus plan", "pricing", "checkout", "subscribe now", "payment method", "billing"]) {
    expect(text, `found "${banned}"`).not.toContain(banned);
  }
}

export async function waitForJobDone(page: Page) {
  await expect(page.getByTestId("download-button")).toBeVisible({ timeout: 150_000 });
}

import { execFileSync } from "node:child_process";

/** Promotes an account using the documented CLI (`npm run admin:promote -- email`). */
export function promoteToAdmin(email: string) {
  execFileSync("npx", ["tsx", "--env-file-if-exists=.env", "scripts/promote-admin.ts", email], { stdio: "pipe" });
}

export async function expectNoHorizontalOverflow(page: Page) {
  // body has overflow-x: hidden as a safety net, so measure the real content width.
  const overflow = await page.evaluate(() => Math.max(document.body.scrollWidth, document.querySelector("main")?.scrollWidth ?? 0) - window.innerWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(1);
}

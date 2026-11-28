import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { fixture } from "../tests/fixtures";
import { expectNoPaywall, registerAndLogin, waitForJobDone } from "./helpers";


test("landing page is free-forever with no pricing", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "FRENZY METHOD", exact: true })).toBeVisible();
  await expect(page.getByText("Your Quality. Preserved.").first()).toBeVisible();
  await expect(page.getByText("Free Forever").first()).toBeVisible();
  await expectNoPaywall(page);
});

test("complete free user journey: register → upload → analyze → optimize → download → history", async ({ page }) => {
  const landscape = fixture("landscape.mp4");
  const portrait = fixture("portrait.mov");
  await registerAndLogin(page);

  // 1. Dashboard with permanent free label and no credit UI
  await expect(page.getByTestId("free-unlimited-label")).toHaveText(/100% FREE — UNLIMITED VIDEO OPTIMIZATION/);
  await expect(page.getByTestId("overview-stats")).toContainText("Videos processed");
  await expectNoPaywall(page);

  // 2. Upload two videos at once (MP4 + MOV) via the file picker
  await page.goto("/dashboard/optimizer");
  await page.getByTestId("file-input").setInputFiles([landscape, portrait]);
  const list = page.getByTestId("asset-list");
  await expect(list.getByText("landscape.mp4")).toBeVisible();
  await expect(list.getByText("portrait.mov")).toBeVisible();
  await expect(list.getByText("Ready")).toHaveCount(2, { timeout: 60_000 });

  // 3. Analyzer + metadata + preview for the landscape MP4
  await list.getByText("landscape.mp4").click();
  await expect(page.getByTestId("analysis-report").first()).toContainText("TikTok readiness");
  await expect(page.getByTestId("metadata-table")).toContainText("1280×720");
  await expect(page.getByTestId("preview-video")).toHaveAttribute("src", /\/api\/assets\/.+\/stream/);
  const canPlay = await page.getByTestId("preview-video").evaluate(
    (v: HTMLVideoElement) => new Promise<boolean>((res) => (v.readyState >= 1 ? res(true) : ((v.onloadedmetadata = () => res(true)), (v.onerror = () => res(false))))),
  );
  expect(canPlay).toBe(true);

  // 4. All four profiles are selectable (none locked)
  for (const key of ["quality-preservation", "tiktok-standard", "high-quality", "custom"]) {
    await page.getByTestId(`profile-${key}`).click();
    await expect(page.getByTestId(`profile-${key}`)).toHaveAttribute("aria-checked", "true");
  }

  // 5. TikTok Standard → live progress → completed
  await page.getByTestId("profile-tiktok-standard").click();
  await page.getByTestId("start-job").click();
  await page.waitForURL(/\/dashboard\/jobs\//);
  await waitForJobDone(page);
  await expect(page.getByTestId("compare-player")).toBeVisible();
  await expect(page.getByTestId("metadata-diff")).toContainText("1080×1920");

  // 6. Download the result
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("download-button").click()]);
  expect(download.suggestedFilename()).toBe("landscape-frenzy-tiktok-standard.mp4");
  const saved = await download.path();
  expect(fs.statSync(saved!).size).toBeGreaterThan(10_000);

  // 7. Quality Preservation on the MOV (stream copy)
  await page.goto("/dashboard/optimizer");
  await page.getByTestId("asset-list").getByText("portrait.mov").click();
  await page.getByTestId("profile-quality-preservation").click();
  await page.getByTestId("start-job").click();
  await page.waitForURL(/\/dashboard\/jobs\//);
  await waitForJobDone(page);
  await expect(page.getByText("copied bit-for-bit")).toBeVisible();

  // 8. Custom profile with user settings
  await page.goto("/dashboard/optimizer");
  await page.getByTestId("asset-list").getByText("landscape.mp4").click();
  await page.getByTestId("profile-custom").click();
  await expect(page.getByTestId("custom-settings")).toBeVisible();
  await page.selectOption("#c-res", "720x1280");
  await page.selectOption("#c-preset", "ultrafast");
  await page.selectOption("#c-fps", "30");
  await page.getByTestId("start-job").click();
  await page.waitForURL(/\/dashboard\/jobs\//);
  await waitForJobDone(page);
  await expect(page.getByTestId("metadata-diff")).toContainText("720×1280");

  // 9. History: search, filter, delete
  await page.goto("/dashboard/history");
  await expect(page.getByTestId("history-row")).toHaveCount(3);
  await page.fill("input[name=q]", "portrait");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByTestId("history-row")).toHaveCount(1);
  await page.goto("/dashboard/history?status=COMPLETED");
  await expect(page.getByTestId("history-row")).toHaveCount(3);
  page.once("dialog", (d) => d.accept());
  await page.getByTestId("delete-job").first().click();
  await expect(page.getByTestId("history-row")).toHaveCount(2);

  // 10. Overview stats reflect the work
  await page.goto("/dashboard");
  await expect(page.getByTestId("overview-stats")).toContainText("Completed");
  await expectNoPaywall(page);

  // 11. Settings: update profile
  await page.goto("/dashboard/settings");
  await page.fill("#p-name", "Renamed Creator");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await expectNoPaywall(page);
});

test("rejects unsupported files in the browser and fake videos on the server", async ({ page }) => {
  await registerAndLogin(page);
  await page.goto("/dashboard/optimizer");
  await page.getByTestId("file-input").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText("Only MP4 and MOV files are supported.")).toBeVisible();
  await page.getByTestId("file-input").setInputFiles(fixture("fake.mp4"));
  await expect(page.getByTestId("asset-list").getByText("Rejected")).toBeVisible({ timeout: 30_000 });
});

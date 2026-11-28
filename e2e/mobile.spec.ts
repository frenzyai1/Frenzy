import { expect, test } from "@playwright/test";
import { fixture } from "../tests/fixtures";
import { expectNoHorizontalOverflow, expectNoPaywall, registerAndLogin, waitForJobDone } from "./helpers";

test("mobile: full flow works on a phone with no horizontal scrolling", async ({ page }) => {
  for (const path of ["/", "/login", "/register", "/status"]) {
    await page.goto(path);
    await expectNoHorizontalOverflow(page);
  }
  await registerAndLogin(page);
  await expect(page.getByTestId("free-unlimited-label")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  // Bottom tab navigation
  await page.getByRole("link", { name: "Optimizer" }).last().click();
  await page.waitForURL("**/dashboard/optimizer");
  await page.getByTestId("file-input").setInputFiles(fixture("tiny.mp4"));
  await expect(page.getByTestId("asset-list").getByText("Ready")).toBeVisible({ timeout: 60_000 });
  await page.getByTestId("asset-list").getByText("tiny.mp4").click();
  await expect(page.getByTestId("analysis-report").first()).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await page.getByTestId("profile-tiktok-standard").click();
  await page.getByTestId("start-job").click();
  await page.waitForURL(/\/dashboard\/jobs\//);
  await waitForJobDone(page);
  await expect(page.getByTestId("compare-player")).toBeVisible();
  await expectNoHorizontalOverflow(page);

  await page.getByRole("link", { name: "History" }).last().click();
  await expect(page.getByTestId("history-card")).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await page.getByRole("link", { name: "Settings" }).last().click();
  await page.waitForURL("**/dashboard/settings");
  await expectNoHorizontalOverflow(page);
  await expectNoPaywall(page);
});

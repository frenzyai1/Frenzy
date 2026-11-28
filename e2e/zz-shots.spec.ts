import { expect, test } from "@playwright/test";
import { fixture } from "../tests/fixtures";
import { registerAndLogin, waitForJobDone } from "./helpers";

const OUT = "/tmp/claude-0/shots";

test("screens", async ({ page }, info) => {
  const tag = info.project.name;
  await registerAndLogin(page);
  await page.goto("/dashboard/optimizer");
  await page.getByTestId("file-input").setInputFiles([fixture("landscape.mp4")]);
  await expect(page.getByTestId("asset-list").getByText("Ready")).toHaveCount(1, { timeout: 60_000 });
  await page.getByTestId("asset-list").getByText("landscape.mp4").click();
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${tag}-optimizer.png`, fullPage: true });
  await page.getByTestId("profile-high-quality").click();
  await page.getByTestId("start-job").click();
  await page.waitForURL(/jobs/);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${tag}-job-progress.png` });
  await waitForJobDone(page);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/${tag}-job-done.png`, fullPage: true });
  await page.goto("/dashboard");
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${tag}-overview.png`, fullPage: true });
  await page.goto("/dashboard/history");
  await page.screenshot({ path: `${OUT}/${tag}-history.png` });
  await page.goto("/dashboard/settings");
  await page.screenshot({ path: `${OUT}/${tag}-settings.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(tag, "horizontal overflow px:", overflow);
});

import { expect, test } from "@playwright/test";
import { expectNoPaywall, login, promoteToAdmin, registerAndLogin, uniqueEmail } from "./helpers";

test("admin can monitor and manage the platform", async ({ browser }) => {
  // A regular user
  const userCtx = await browser.newContext();
  const userPage = await userCtx.newPage();
  const regular = await registerAndLogin(userPage, uniqueEmail("regular"));

  // Regular users cannot reach admin pages or APIs
  const r = await userPage.goto("/admin");
  expect(r?.status()).toBe(404);
  expect((await userPage.request.get("/api/admin/system")).status()).toBe(403);

  // An administrator (promoted with the CLI)
  const adminCtx = await browser.newContext();
  const page = await adminCtx.newPage();
  const adminEmail = uniqueEmail("admin");
  await registerAndLogin(page, adminEmail);
  promoteToAdmin(adminEmail);
  // Roles are read from the database on every request, so the promotion applies without re-login.

  // Overview
  await page.goto("/admin");
  await expect(page.getByTestId("admin-stats")).toContainText("Users");
  await expect(page.getByTestId("admin-stats")).toContainText("Workers online");
  await expect(page.getByText("Queue health")).toBeVisible();
  await expectNoPaywall(page);
  const body = (await page.locator("body").innerText()).toLowerCase();
  for (const banned of ["revenue", "credit sales", "subscriptions sold", "payments"]) expect(body).not.toContain(banned);

  // Users: search, disable (login blocked), re-enable
  await page.goto(`/admin/users?q=${encodeURIComponent(regular.email)}`);
  await page.getByTestId("users-table").getByText(regular.email).click();
  page.once("dialog", (d) => d.accept("E2E abuse test"));
  await page.getByTestId("disable-user").click();
  await expect(page.getByText("Account disabled")).toBeVisible();

  const blocked = await browser.newContext();
  const bp = await blocked.newPage();
  await bp.goto("/login");
  await bp.fill("#email", regular.email);
  await bp.fill("#password", regular.password);
  await bp.click("button[type=submit]");
  await expect(bp.getByText("This account has been disabled")).toBeVisible();
  // The already-open session is revoked immediately as well
  await userPage.goto("/dashboard");
  await expect(userPage).toHaveURL(/\/login/);
  await blocked.close();

  await page.getByTestId("enable-user").click();
  await expect(page.getByText("Account disabled")).toHaveCount(0);

  // Jobs across all users
  await page.goto("/admin/jobs");
  await expect(page.getByTestId("admin-jobs-table")).toBeVisible();

  // Queue & workers: live heartbeat, pause/resume, storage
  await page.goto("/admin/system");
  await expect(page.getByTestId("workers-table")).toContainText("ffmpeg", { ignoreCase: true }).catch(async () => {
    await expect(page.getByTestId("workers-table").locator("tbody tr")).not.toHaveCount(0);
  });
  await page.getByTestId("queue-process-toggle").click();
  await expect(page.getByTestId("queue-cards")).toContainText("Paused");
  await page.getByTestId("queue-process-toggle").click();
  await expect(page.getByTestId("queue-cards")).not.toContainText("Paused");
  await expect(page.getByTestId("storage-stats")).toContainText("Original uploads");

  // Maintenance mode is visible to users, then switched off
  await page.goto("/admin/settings");
  await page.getByTestId("maintenance-toggle").click();
  await page.fill("#m-msg", "E2E maintenance window");
  await page.getByTestId("save-maintenance").click();
  await expect(page.getByText("Settings saved and applied.")).toBeVisible();
  const p2 = await userCtx.newPage();
  await login(p2, regular.email, regular.password);
  await expect(p2.getByText("E2E maintenance window")).toBeVisible();
  const res = await p2.request.post("/api/uploads", { data: { filename: "a.mp4", size: 1000, contentType: "video/mp4" } });
  expect(res.status()).toBe(503);
  await page.getByTestId("maintenance-toggle").click();
  await page.fill("#m-msg", "");
  await page.getByTestId("save-maintenance").click();
  await expect(page.getByText("Settings saved and applied.")).toBeVisible();

  // Events & audit trail
  await page.goto("/admin/errors?category=UPLOAD");
  await expect(page.getByRole("heading", { name: "Errors & events" })).toBeVisible();
  await page.goto("/admin/audit");
  const audit = page.getByTestId("audit-table");
  for (const action of ["user.disable", "user.enable", "queue.pause", "queue.resume", "settings.update"]) await expect(audit).toContainText(action);

  await userCtx.close();
  await adminCtx.close();
});

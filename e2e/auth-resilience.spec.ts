import { expect, test } from "@playwright/test";
import { login, uniqueEmail, verificationLink } from "./helpers";

/**
 * Regression tests for "registration keeps loading forever":
 * the form must always come back from a failed request, and auth must keep working
 * (with rate limits still enforced in memory) while Redis is down.
 */
test("register form recovers from a network failure ('Failed to fetch')", async ({ page }) => {
  await page.route("**/api/account/register", (route) => route.abort("failed"));
  await page.goto("/register");
  await page.fill("#name", "Offline Tester");
  await page.fill("#email", uniqueEmail("offline"));
  await page.fill("#password", "frenzy1234");
  const submit = page.locator("button[type=submit]");
  await submit.click();
  await expect(page.getByText("Couldn't reach the server")).toBeVisible();
  await expect(submit).toBeEnabled();
  await expect(submit).toHaveText("Create free account");
});

test("register → verify → login → dashboard works while Redis is down", async ({ page }) => {
  test.skip(process.env.E2E_REDIS_OUTAGE !== "1", "Run with Redis stopped and E2E_REDIS_OUTAGE=1");
  const email = uniqueEmail("redisdown");
  await page.goto("/register");
  await page.fill("#name", "Redis Down");
  await page.fill("#email", email);
  await page.fill("#password", "frenzy1234");
  const t0 = Date.now();
  await page.click("button[type=submit]");
  await expect(page.getByTestId("verify-sent")).toBeVisible({ timeout: 10_000 });
  expect(Date.now() - t0).toBeLessThan(10_000);

  const link = new URL(await verificationLink(email));
  await page.goto(link.pathname + link.search);
  await expect(page.getByTestId("verify-ok")).toBeVisible();

  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", "wrongpass1");
  await page.click("button[type=submit]");
  await expect(page.getByText("Invalid email or password.")).toBeVisible({ timeout: 10_000 });

  await login(page, email, "frenzy1234");
  await expect(page.getByTestId("overview-stats")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Workers offline").or(page.getByText("Degraded"))).toBeVisible();
});

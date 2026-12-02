import { type Page } from "@playwright/test";
import { expect, hydrated, test } from "./fixtures";

async function signIn(page: Page, suffix: string) {
  const email = `session-${suffix}-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
  return email;
}

test("refreshing keeps you signed in, while opening a new tab requires signing in again", async ({ page, context }) => {
  await signIn(page, "new-tab");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);

  // Refreshing the current tab keeps the user signed in.
  await page.reload();
  await expect(page).toHaveURL(/\/board/);

  // Returning to "/" in a new tab does not auto-sign-in and shows the calm notice.
  const tab2 = await context.newPage();
  await tab2.goto("/");
  await hydrated(tab2);
  await expect(tab2.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(tab2.getByText("You left the page, so your session ended. Sign in again to continue.")).toBeVisible();
  await tab2.close();
});

test("opening a signed-in route in a new tab ends the session and sends you to sign in", async ({ page, context }) => {
  await signIn(page, "new-tab-board");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);
  await page.close();

  const tab2 = await context.newPage();
  await tab2.goto("/board");
  await tab2.waitForURL((url) => url.pathname === "/");
  await hydrated(tab2);
  await expect(tab2.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(tab2.getByText("You left the page, so your session ended. Sign in again to continue.")).toBeVisible();
  await tab2.close();
});

test("navigating away to another site and returning via Back requires signing in again", async ({ page }) => {
  await signIn(page, "leave-back");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);

  await page.route("https://example.invalid/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>External site</body></html>" }),
  );
  await page.evaluate(() => {
    window.location.href = "https://example.invalid/";
  });
  await expect(page).toHaveURL("https://example.invalid/");

  await page.goBack();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("You left the page, so your session ended. Sign in again to continue.")).toBeVisible();
});

test("idle timeout warns first, lets you stay signed in, and signs out if ignored", async ({ page }) => {
  await page.clock.install();
  await signIn(page, "idle");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);

  // 14 minutes 5 seconds of inactivity shows the warning dialog.
  await page.clock.fastForward("14:05");
  const warning = page.getByRole("dialog", { name: "Still there?" });
  await expect(warning).toBeVisible();

  await warning.getByRole("button", { name: "Stay signed in", exact: true }).click();
  await expect(warning).toBeHidden();
  await expect(page).toHaveURL(/\/board/);

  // Ignoring the timeout past 15 minutes ends the session cleanly.
  await page.clock.fastForward("15:05");
  await page.waitForURL((url) => url.pathname === "/" && url.searchParams.get("reason") === "timeout");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("Signed out after being away. Sign in again to continue.")).toBeVisible();
});

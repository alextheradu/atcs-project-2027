import { type Page } from "@playwright/test";
import { expect, hydrated, test } from "./fixtures";

async function signIn(page: Page, suffix: string) {
  const email = `session-${suffix}-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
  return email;
}

async function enableSignOutOnLeave(page: Page, timeoutMinutes?: string) {
  await page.goto("/settings?tab=security");
  await page.getByRole("checkbox", { name: "Sign out when you leave", exact: true }).check();
  if (timeoutMinutes !== undefined) {
    await page.getByRole("combobox", { name: "Time out after inactivity", exact: true }).selectOption(timeoutMinutes);
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
}

test("by default new tabs stay signed in; enabling Sign out when you leave ends the session on new tabs", async ({ page, context }) => {
  await signIn(page, "security-toggle");
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);

  // Default: signOutOnLeave is off, so another tab stays signed in.
  const tabWhileOff = await context.newPage();
  await tabWhileOff.goto("/board");
  await hydrated(tabWhileOff);
  await expect(tabWhileOff).toHaveURL(/\/board/);
  await tabWhileOff.close();

  await enableSignOutOnLeave(page);

  // Refreshing the current tab keeps the user signed in.
  await page.reload();
  await expect(page).toHaveURL(/\/settings\?tab=security/);

  // Returning to "/" in a new tab does not auto-sign-in and shows the calm notice.
  const tab2 = await context.newPage();
  await tab2.goto("/");
  await hydrated(tab2);
  await expect(tab2.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(tab2.getByText("You left the page, so your session ended. Sign in again to continue.")).toBeVisible();
  await tab2.close();
});

test("when Sign out when you leave is on, opening a signed-in route in a new tab ends the session", async ({ page, context }) => {
  await signIn(page, "new-tab-board");
  await enableSignOutOnLeave(page);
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

test("when Sign out when you leave is on, leaving to another site and returning via Back requires signing in again", async ({ page }) => {
  await signIn(page, "leave-back");
  await enableSignOutOnLeave(page);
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

test("configured inactivity timeout warns first, lets you stay signed in, and signs out if ignored", async ({ page }) => {
  await signIn(page, "idle");
  await page.goto("/settings?tab=security");
  await page.getByRole("combobox", { name: "Time out after inactivity", exact: true }).selectOption("5");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();

  await page.clock.install();
  await page.goto("/board");
  await expect(page).toHaveURL(/\/board/);

  // 4 minutes 5 seconds of inactivity (with 5-minute timeout) shows the warning dialog.
  await page.clock.fastForward("04:05");
  const warning = page.getByRole("dialog", { name: "Still there?" });
  await expect(warning).toBeVisible();

  await warning.getByRole("button", { name: "Stay signed in", exact: true }).click();
  await expect(warning).toBeHidden();
  await expect(page).toHaveURL(/\/board/);

  // Ignoring the timeout past 5 minutes ends the session cleanly.
  await page.clock.fastForward("05:05");
  await page.waitForURL((url) => url.pathname === "/" && url.searchParams.get("reason") === "timeout");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.getByText("Signed out after being away. Sign in again to continue.")).toBeVisible();
});

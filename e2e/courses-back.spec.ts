import { expect, test } from "./fixtures";
import { type Page } from "@playwright/test";

// Back from a class page returns to Classes as the student left it: typed search text and opened subjects stay.
// Next keeps recent routes mounted but hidden (Activity), so nothing above the page may remount it on navigation.

async function signIn(page: Page) {
  const response = await page.request.get(`/api/dev-login?email=courses-back-${Date.now()}-${test.info().workerIndex}@example.test&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
}

test("Back from a class page keeps the search text and opened subjects", async ({ page }) => {
  await signIn(page);
  await page.goto("/courses");

  const subject = page.locator("details").filter({ visible: true }).first();
  await subject.locator("summary").click();
  await expect(subject).toHaveAttribute("open", "");
  await page.getByLabel("Search").fill("not submitted yet");

  await subject.getByRole("link").first().click();
  await expect(page).toHaveURL(/\/courses\/[^/?]+$/);

  await page.goBack();
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByLabel("Search")).toHaveValue("not submitted yet");
  await expect(page.locator("details[open]").filter({ visible: true })).toHaveCount(1);
});

test("Back from another section keeps the Classes search text", async ({ page }) => {
  await signIn(page);
  await page.goto("/courses");
  await page.getByLabel("Search").fill("still here");

  await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Board" }).click();
  await expect(page).toHaveURL(/\/board/);

  await page.goBack();
  await expect(page).toHaveURL(/\/courses$/);
  await expect(page.getByLabel("Search")).toHaveValue("still here");
});

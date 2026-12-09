import { expect, test } from "./fixtures";

// The theme is picked in Settings, applied at once, and kept in the browser across reloads. The account is synthetic.

test("a theme picked in settings repaints the page and survives a reload", async ({ page }) => {
  const email = `themes-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT&grade=10`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/settings");
  const html = page.locator("html");
  const pageColor = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await expect(html).toHaveAttribute("data-theme", "dark");
  expect(await pageColor()).toBe("rgb(22, 22, 22)");

  const themes = page.getByRole("radiogroup", { name: "Theme", exact: true });
  await expect(themes.getByRole("radio", { name: "Dark", exact: true })).toBeChecked();
  await themes.getByRole("radio", { name: "Catppuccin Mocha", exact: true }).click();
  await expect(html).toHaveAttribute("data-theme", "mocha");
  await expect(themes.getByRole("radio", { name: "Catppuccin Mocha", exact: true })).toBeChecked();
  expect(await pageColor()).toBe("rgb(30, 30, 46)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#1e1e2e");

  // Kept across a reload and on other pages, with no flash of the default: the attribute is set before hydration.
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "mocha");
  await page.goto("/courses");
  expect(await pageColor()).toBe("rgb(30, 30, 46)");

  await page.goto("/settings");
  await page.getByRole("radio", { name: "Light", exact: true }).click();
  expect(await pageColor()).toBe("rgb(255, 255, 255)");
  await page.getByRole("radio", { name: "AMOLED", exact: true }).click();
  expect(await pageColor()).toBe("rgb(0, 0, 0)");
});

test("match device follows the device's light or dark setting", async ({ page }) => {
  const email = `themes-device-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT&grade=10`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");

  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/settings");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("radio", { name: "Match device", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

import { expect, test } from "./fixtures";

test("students can step back during onboarding and change earlier answers", async ({ page }) => {
  const email = `onboarding-back-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT&onboarding=1`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/onboarding");
  await page.getByRole("checkbox", { name: "I am 13 or older", exact: true }).check();
  await page.getByRole("button", { name: "9th", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Privacy and terms", exact: true })).toBeVisible();

  // Back from Privacy and terms returns to grade selection with confirmation kept.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What grade are you in?", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "I am 13 or older", exact: true })).toBeChecked();

  await page.getByRole("button", { name: "10th", exact: true }).click();
  await page.getByRole("checkbox", { name: "I have read the privacy policy and terms and I agree.", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Back on the first learn card returns to Privacy and terms with the checkbox still checked.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Privacy and terms", exact: true })).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "I have read the privacy policy and terms and I agree.", exact: true })).toBeChecked();

  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();

  await page.getByRole("combobox", { name: "Math in 8th grade", exact: true }).selectOption("ALGEBRA_I");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Anything you want to study or work in?", exact: true })).toBeVisible();

  await page.getByRole("textbox", { name: "Intended major or career", exact: true }).fill("Biology");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "You are set up", exact: true })).toBeVisible();

  // Reload on the final step, then step back and verify saved answers remain filled in.
  await page.reload();
  await expect(page.getByRole("heading", { name: "You are set up", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Notifications and install", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Intended major or career", exact: true })).toHaveValue("Biology");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Math in 8th grade", exact: true })).toHaveValue("ALGEBRA_I");

  // Update the earlier math answer and finish onboarding.
  await page.getByRole("combobox", { name: "Math in 8th grade", exact: true }).selectOption("PRE_ALGEBRA");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Open my board", exact: true }).click();
  await expect(page).toHaveURL(/\/board\?tour=1$/);
});

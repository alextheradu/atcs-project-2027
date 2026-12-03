import { expect, test } from "./fixtures";

// An 8th grader who takes Geometry: the short background form, Algebra II on the starter board, the placement
// tests tab, and marking a class as a summer class. The account is synthetic.

test("an 8th grader in Geometry gets Algebra II, sees placement tests, and marks a summer class", async ({ page }) => {
  const email = `incoming-geometry-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT&onboarding=1`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/onboarding");
  await page.getByRole("checkbox", { name: "I am 13 or older", exact: true }).check();
  await page.getByRole("button", { name: "8th", exact: true }).click();
  await page.getByRole("checkbox", { name: "I have read the privacy policy and terms and I agree.", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();

  // The other grades are optional and start folded away.
  await expect(page.getByRole("heading", { name: "Tell us about you", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Science grade", exact: true })).toBeHidden();
  await page.getByText("Add your other grades (optional)", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Science grade", exact: true })).toBeVisible();

  await page.getByRole("combobox", { name: "Math in 8th grade", exact: true }).selectOption("GEOMETRY");
  await page.getByRole("combobox", { name: "Math grade", exact: true }).selectOption("A");
  await page.getByRole("checkbox", { name: "I'm answering honestly", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Open my board", exact: true }).click();
  await page.waitForURL(/\/board\?tour=1$/);

  // Algebra II sits in 9th grade, and the missing high school Geometry is a note for the supervisor, not a lock.
  const math = page.getByRole("group", { name: "Math, 9th grade", exact: true });
  const tile = math.getByRole("button", { name: /^Algebra II with Trigonometry, / });
  await expect(tile).toBeVisible();
  await expect(tile).toContainText("You took Geometry in 8th grade.");
  await expect(tile).not.toContainText("Locked");

  // Marking it as a summer class is saved and shown on the tile.
  await tile.click();
  const sheet = page.getByRole("dialog", { name: "Algebra II with Trigonometry", exact: true });
  await sheet.getByRole("combobox", { name: "How you take it", exact: true }).selectOption("SUMMER");
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(tile).toContainText("Summer");
  await page.reload();
  await expect(page.getByRole("group", { name: "Math, 9th grade", exact: true }).getByRole("button", { name: /^Algebra II with Trigonometry, / })).toContainText("Summer");

  // Placement tests: the math note for Geometry, and the science exams.
  await page.getByRole("link", { name: "Placement tests", exact: true }).click();
  await page.waitForURL(/view=placement-tests/);
  await expect(page.getByText("Math after Geometry in 8th grade", { exact: true })).toBeVisible();
  await expect(page.getByText("Science placement exams", { exact: true })).toBeVisible();
  await expect(page.getByText("No dates posted yet.", { exact: false })).toBeVisible();

  // The math map starts from Geometry.
  await page.goto("/courses?view=pathways&subject=math");
  await expect(page.getByRole("group", { name: "Math, starting from Geometry in 8th grade" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Grades you need", exact: true })).toBeVisible();
});

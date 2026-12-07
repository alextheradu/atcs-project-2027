import { expect, test } from "./fixtures";
import { type Page } from "@playwright/test";

// The Board: one plan per student, rows by subject, columns by grade. Accounts are synthetic and unique per run.

async function signIn(page: Page, role = "STUDENT") {
  const response = await page.request.get(`/api/dev-login?email=board-${Date.now()}-${test.info().workerIndex}@example.test&role=${role}`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
}

const status = (page: Page) => page.getByText(/^[\d.]+ of [\d.]+ credits\./);
const cell = (page: Page, row: string, grade: number) => page.getByRole("group", { name: `${row}, ${grade}th grade`, exact: true });

test("a new student starts a board, fills a spot, and moves the class", async ({ page }) => {
  await signIn(page);
  await page.goto("/dashboard");
  await page.waitForURL(/\/board$/);
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await expect(status(page)).toHaveText(/^0 of 120 credits\. \d+ empty spots left to graduate\.$/);

  // An empty spot opens the add panel already narrowed to that requirement.
  await cell(page, "Math", 9).getByRole("button", { name: "Pick a math class for 9th grade", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a course" });
  await expect(dialog.getByText("Showing classes that count toward")).toBeVisible();
  const first = dialog.getByRole("listitem").first();
  const name = (await first.locator(".font-medium").first().textContent())!;
  await first.getByRole("button", { name: "Add", exact: true }).click();
  // The panel stays open, says where the class went, and marks the row.
  await expect(dialog.getByRole("status")).toHaveText(`Added ${name} to 9th grade`);
  await expect(dialog.getByRole("button", { name: "Added to 9th grade", exact: true })).toBeDisabled();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();

  const tile = cell(page, "Math", 9).getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, `) });
  await expect(tile).toBeVisible();
  await expect(status(page)).toHaveText(/^[1-9][\d.]* of 120 credits\./);
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();

  // The sheet moves a class without dragging.
  await tile.click();
  const sheet = page.getByRole("dialog", { name });
  await sheet.getByRole("button", { name: "10th", exact: true }).click();
  await expect(cell(page, "Math", 10).getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, `) })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();
  await page.reload();
  await expect(cell(page, "Math", 10).getByRole("button", { name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}, `) })).toBeVisible();
});

test("old plan links land on the board", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await expect(status(page)).toBeVisible();
  for (const path of ["/plans", "/dashboard", "/notifications", "/plans/doesnotexist123?tour=1"]) {
    await page.goto(path);
    await page.waitForURL(/\/board(\?tour=1)?$/);
  }
  await expect(page.getByRole("complementary", { name: "How the board works" })).toBeVisible();
});

test("the board fits a 360px phone and switches grades", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  const grades = page.getByRole("tablist", { name: "Grade" });
  await expect(grades).toBeVisible();
  await grades.getByRole("tab", { name: "11th", exact: true }).click();
  await expect(grades.getByRole("tab", { name: "11th", exact: true })).toHaveAttribute("aria-selected", "true");
  await grades.getByRole("tab", { name: "All", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("a class with no listed requirements still answers first", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await expect(status(page)).toBeVisible();
  await page.goto("/courses/english-i");
  await expect(page.getByText(/^You can take this in 9th grade\.$/)).toBeVisible();
});

test("special cases are available on a phone before starting a board", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page.goto("/board");
  const views = page.getByRole("navigation", { name: "Board view" });
  await views.getByRole("link", { name: "Special cases" }).click();
  await expect(page).toHaveURL(/\/board\?view=special-cases$/);
  await expect(views.getByRole("link", { name: "Special cases" })).toHaveAttribute("aria-current", "page");
  for (const name of ["Financial Literacy", "Zero Period Gym", "Advanced courses over the summer", "Pascack Period", "Teacher Assistant Program", "Satellite School", "Virtual High School"]) {
    await expect(page.getByText(name, { exact: true })).toBeVisible();
  }
  const summerCard = page.locator("article", { hasText: "Advanced courses over the summer" });
  await expect(summerCard).toContainText("Speak with your current teacher or your department supervisor for a recommendation");
  await expect(summerCard).not.toContainText("Jessica Nuzzi");
  await expect(page.getByRole("link", { name: "Pascack Hills counselor directory" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Pascack Valley counselor directory" })).toBeVisible();
  const supervisors = page.getByRole("region", { name: "Department supervisors" });
  await expect(supervisors).toBeVisible();
  for (const name of ["Ms. Tara Flannery", "Ms. Megan Graziano", "Ms. Chiara Kupiec", "Ms. Valerie Mattessich", "Dr. Jessica Nuzzi", "Mr. Joseph Orlak", "Mr. Steven Papa", "Dr. Sean Struncis", "Mr. William VanKersen"]) {
    await expect(supervisors.getByText(name, { exact: true })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await views.getByRole("link", { name: "Plan" }).click();
  await expect(page.getByRole("button", { name: "Start your board", exact: true })).toBeVisible();
});

test("any box takes an extra class, and an extra science sits in the Science row", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();

  // The box opens the add panel on that grade, narrowed to that subject.
  await cell(page, "Science", 12).getByRole("button", { name: "Add a class to Science, 12th grade", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add a course" });
  await expect(picker.getByRole("combobox", { name: "Grade to add to" })).toHaveValue("12");
  await expect(picker.getByText("Showing Science classes")).toBeVisible();
  // AP Environmental Science counts toward no science requirement, so it is purely extra.
  await picker.getByRole("textbox", { name: "Search courses" }).fill("AP Environmental Science");
  await picker.getByRole("listitem").first().getByRole("button", { name: "Add", exact: true }).click();
  await picker.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();

  await page.reload();
  await expect(cell(page, "Science", 12).getByRole("button", { name: /^AP Environmental Science, / })).toBeVisible();
  await expect(status(page)).toHaveText(/^5 of 120 credits\./);
});

test("Teacher Assistant length changes the saved credit total", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await page.getByRole("button", { name: "Add a class", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Add a course" });
  await picker.getByRole("combobox", { name: "Grade to add to" }).selectOption("11");
  await picker.getByRole("textbox", { name: "Search courses" }).fill("Teacher Assistant Program");
  await picker.getByRole("button", { name: "Add half year (2.5 cr)", exact: true }).click();
  await picker.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();
  await page.reload();
  await expect(status(page)).toHaveText(/^2\.5 of 120 credits\./);
  await cell(page, "Electives", 11).getByRole("button", { name: /^Teacher Assistant Program, / }).click();
  const sheet = page.getByRole("dialog", { name: "Teacher Assistant Program" });
  const length = sheet.getByRole("combobox", { name: "Program length" });
  await expect(length).toHaveValue("2.5");
  await length.selectOption("5");
  await expect(length).toBeEnabled();
  await page.reload();
  await expect(status(page)).toHaveText(/^5 of 120 credits\./);
});

test("the Teacher Assistant course page keeps the chosen length until it is added", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await expect(status(page)).toBeVisible();
  await page.goto("/courses/teacher-assistant-program");
  const length = page.getByRole("combobox", { name: "Program length" });
  await length.selectOption("2.5");
  await page.reload();
  await expect(length).toHaveValue("2.5");
  await page.getByRole("button", { name: "Add to my board", exact: true }).click();
  await expect(page.getByRole("link", { name: "Open my board" })).toBeVisible();
  await page.getByRole("link", { name: "Open my board" }).click();
  await expect(status(page)).toHaveText(/^2\.5 of 120 credits\./);
});

test("the class sheet keeps focus on a grade button and shows a failed save inside it", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await page.getByRole("button", { name: "Add a class", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a course" });
  await dialog.getByRole("combobox", { name: "Grade to add to", exact: true }).selectOption("9");
  await dialog.getByRole("textbox", { name: "Search courses", exact: true }).fill("English I");
  await dialog.getByRole("listitem").filter({ has: page.getByText("English I", { exact: true }) }).getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Added English I to 9th grade" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  const tile = page.getByRole("group", { name: /, 9th grade$/ }).getByRole("button", { name: /^English I, / });
  await tile.click();
  const sheet = page.getByRole("dialog", { name: "English I" });

  const tenth = sheet.getByRole("button", { name: "10th", exact: true });
  await tenth.click();
  await expect(page.getByRole("group", { name: "English, 10th grade" }).getByRole("button", { name: /^English I, / })).toBeAttached();
  await expect(tenth).toBeFocused();
  await expect(sheet.getByRole("button", { name: "Remove from board", exact: true })).toBeVisible();

  // The next save reaches the server but the answer never arrives: the sheet says so and offers a retry.
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && route.request().headers()["next-action"]) {
      await route.fetch();
      await route.abort("failed");
    } else await route.continue();
  });
  await sheet.getByRole("button", { name: "11th", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Retry change", exact: true })).toBeVisible();
  await page.unroute("**/*");
  await sheet.getByRole("button", { name: "Retry change", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Retry change", exact: true })).toHaveCount(0);
});

test("completed class grades stay hidden until Show grades is clicked, and hide again when leaving the tab", async ({ page }) => {
  await signIn(page);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await page.getByRole("button", { name: "Add a class", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a course" });
  await dialog.getByRole("combobox", { name: "Grade to add to", exact: true }).selectOption("9");
  await dialog.getByRole("textbox", { name: "Search courses", exact: true }).fill("English I");
  await dialog.getByRole("listitem").filter({ has: page.getByText("English I", { exact: true }) }).getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Added English I to 9th grade" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();

  const tile = cell(page, "English", 9).getByRole("button", { name: /^English I, / });
  await tile.click();
  const sheet = page.getByRole("dialog", { name: "English I" });
  await sheet.getByRole("combobox", { name: "Status", exact: true }).selectOption("COMPLETED");
  await expect(sheet.getByText("Hidden", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Show grades", exact: true }).click();
  await sheet.getByRole("combobox", { name: "Grade you got", exact: true }).selectOption("A_PLUS");
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();

  // Revealed while on the Board, then hides automatically when switching browser tabs.
  await expect(tile).toContainText("Done, A+");
  const toggle = page.getByRole("button", { name: "Hide grades", exact: true });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.getByRole("button", { name: "Show grades", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(tile).toContainText("Done");
  await expect(tile).not.toContainText("A+");

  // Reveals again on click, and hides automatically when leaving to another tab or route.
  await page.getByRole("button", { name: "Show grades", exact: true }).click();
  await expect(tile).toContainText("Done, A+");
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Classes" }).click();
  await expect(page).toHaveURL(/\/courses$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/board$/);
  await expect(page.getByRole("button", { name: "Show grades", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(tile).not.toContainText("A+");
});

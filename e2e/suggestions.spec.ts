import { expect, test } from "./fixtures";
import { type Page } from "@playwright/test";

// Class suggestions on the Board (docs/spec/15-recommendations.md). Accounts are synthetic and unique per run.

async function signIn(page: Page, grade: number) {
  const response = await page.request.get(`/api/dev-login?email=suggest-${Date.now()}-${test.info().workerIndex}@example.test&role=STUDENT&grade=${grade}`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
}

const cell = (page: Page, row: string, grade: number) => page.getByRole("group", { name: `${row}, ${grade}th grade`, exact: true });
const tile = (page: Page, row: string, grade: number, name: string) => cell(page, row, grade).getByRole("button", { name: new RegExp(`^${name}, `) });
const idle = (page: Page) => expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();

async function addClass(page: Page, name: string, grade: number) {
  await page.getByRole("button", { name: "Add a class", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a course" });
  await dialog.getByRole("combobox", { name: "Grade to add to", exact: true }).selectOption(String(grade));
  await dialog.getByRole("textbox", { name: "Search courses", exact: true }).fill(name);
  const row = dialog.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
  await row.getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("status")).toHaveText(`Added ${name} to ${grade}th grade`);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await idle(page);
}

test("an empty board asks for past classes instead of stacking everything in 12th grade", async ({ page }) => {
  await signIn(page, 11);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await idle(page);
  // Finished years show what to add, and each later year has one English spot, not three.
  await expect(cell(page, "English", 9).getByRole("button", { name: "Add the English class you took in 9th grade", exact: true })).toBeVisible();
  await expect(cell(page, "English", 10).getByRole("button", { name: "Add the English class you took in 10th grade", exact: true })).toBeVisible();
  await expect(cell(page, "English", 12).getByRole("button")).toHaveCount(1);
  const banner = page.getByRole("complementary", { name: "Class suggestions" });
  await expect(banner).toContainText("9th and 10th grade are empty");
  await expect(banner.getByRole("link", { name: "Import your transcript", exact: true })).toHaveAttribute("href", "/import");
});

test("suggestions follow the classes on the board, and the student picks", async ({ page }) => {
  await signIn(page, 10);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await idle(page);
  await addClass(page, "Honors Biology", 9);
  await addClass(page, "Honors Chemistry", 10);

  // The banner is the way in. The first visit offers the questions, which can be skipped.
  const banner = page.getByRole("complementary", { name: "Class suggestions" });
  await expect(banner).toContainText(/\d+ suggested class(es)? for 11th/);
  await banner.getByRole("button", { name: "See suggestions", exact: true }).click();
  const questions = page.getByRole("dialog", { name: "A few questions" });
  await questions.getByRole("button", { name: "Coding and computer science", exact: true }).click();
  await questions.getByRole("group", { name: "Free time in 11th grade", exact: true }).getByRole("button", { name: "Lots", exact: true }).click();
  await questions.getByRole("button", { name: "Save and see suggestions", exact: true }).click();
  const all = page.getByRole("dialog", { name: "Suggested classes" });
  await expect(all.getByRole("region", { name: "11th grade suggestions" })).toContainText("Honors Physics");
  await all.getByRole("button", { name: "Close", exact: true }).click();

  // The box on the board names the pick. Opening it shows every option, with the usual next class marked.
  await cell(page, "Science", 11).getByRole("button", { name: "Suggested for Science, 11th grade: Honors Physics. See options.", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Science, 11th grade" });
  await expect(sheet.getByRole("listitem").first()).toContainText("Honors Physics");
  await expect(sheet.getByRole("listitem").first()).toContainText("Next after Honors Chemistry");
  await expect(sheet.getByRole("listitem").filter({ hasText: "AP Physics I" })).toContainText("Step up");

  // Asking to be pushed moves the mark to the step up, and it is remembered.
  await sheet.getByRole("group", { name: "Level for Science", exact: true }).getByRole("button", { name: "Push me", exact: true }).click();
  await expect(sheet.getByRole("listitem").first()).toContainText("AP Physics I");
  await expect(sheet.getByText("You chose this.")).toBeVisible();
  await sheet.getByRole("button", { name: "Add AP Physics I to 11th grade", exact: true }).click();
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(tile(page, "Science", 11, "AP Physics I")).toBeVisible();
  await idle(page);
  await page.reload();
  await expect(tile(page, "Science", 11, "AP Physics I")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Free time in 11th grade: Lots of free time\. Change\.$/ }).first()).toBeVisible();
});

test("fill this year adds every suggested class, and a planned class is removed and brought back in one tap each", async ({ page }) => {
  await signIn(page, 10);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await idle(page);
  await addClass(page, "Honors Biology", 9);
  await addClass(page, "Honors Chemistry", 10);

  await page.getByRole("button", { name: /^Fill 11th grade with \d+ suggested class(es)?$/ }).first().click();
  await expect(tile(page, "Science", 11, "Honors Physics")).toBeVisible();
  await expect(tile(page, "PE and Health", 11, "Physical Education/Health 11")).toBeVisible();
  await idle(page);
  await expect(page.getByRole("button", { name: /^Fill 11th grade/ })).toHaveCount(0);

  await cell(page, "Science", 11).getByRole("button", { name: "Remove Honors Physics from 11th grade", exact: true }).click();
  await expect(tile(page, "Science", 11, "Honors Physics")).toHaveCount(0);
  const undo = page.getByRole("status").filter({ hasText: "Removed Honors Physics." });
  await idle(page);
  await undo.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(tile(page, "Science", 11, "Honors Physics")).toBeVisible();
  await idle(page);
  await page.reload();
  await expect(tile(page, "Science", 11, "Honors Physics")).toBeVisible();
});

test("a class page puts a class on the want list, and the board suggests a year for it", async ({ page }) => {
  await signIn(page, 10);
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await idle(page);
  await page.goto("/courses/introduction-to-computer-science-and-app-development");
  const want = page.getByRole("button", { name: "I want to take this", exact: true });
  await want.click();
  await expect(page.getByRole("button", { name: "On my want list", exact: true })).toBeEnabled();
  await page.goto("/board");
  await page.getByRole("complementary", { name: "Class suggestions" }).getByRole("button", { name: /suggest/i }).click();
  const dialog = page.getByRole("dialog", { name: "Suggested classes" });
  await expect(dialog.getByRole("listitem").filter({ hasText: "Introduction to Computer Science and App Development" })).toContainText("You said you want this");
});

import { expect, test } from "./fixtures";
import { type Page } from "@playwright/test";

// Staff home. Accounts are synthetic and unique per run.

async function signIn(page: Page, role: string, extra = "") {
  const response = await page.request.get(`/api/dev-login?email=students-${role.toLowerCase()}-${Date.now()}-${test.info().workerIndex}@pascack.org&role=${role}${extra}`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();
}

const views = (page: Page) => page.getByRole("navigation", { name: "Students view" });

test("a counselor lands on Students with review, gaps and demand", async ({ page }) => {
  await signIn(page, "COUNSELOR");
  await page.goto("/dashboard");
  await page.waitForURL(/\/students$/);
  for (const label of ["Needs a look", "Graduation gaps", "Course demand"]) {
    await expect(views(page).getByRole("link", { name: new RegExp(`^${label}`) })).toBeVisible();
  }
  await expect(page.getByRole("heading", { name: "Plans sent for review", exact: true })).toBeVisible();
  await views(page).getByRole("link", { name: /^Course demand/ }).click();
  await expect(page).toHaveURL(/tab=demand/);
  await expect(page.getByRole("link", { name: "Most students", exact: true })).toBeVisible();
});

test("a supervisor sees only placement reviews", async ({ page }) => {
  await signIn(page, "SUPERVISOR", "&dept=MATH");
  await page.goto("/students");
  await expect(page.getByRole("heading", { name: "Placement reviews to decide", exact: true })).toBeVisible();
  await expect(views(page)).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Plans sent for review", exact: true })).toHaveCount(0);
  // Asking for a hidden tab falls back to the default.
  await page.goto("/students?tab=demand");
  await expect(page.getByRole("heading", { name: "Placement reviews to decide", exact: true })).toBeVisible();
});

test("old staff pages redirect, and hidden admin tabs stay refused", async ({ page }) => {
  await signIn(page, "COUNSELOR");
  // The old counselor dashboard was mostly course demand, so its address opens that tab.
  await page.goto("/counselor");
  await page.waitForURL(/\/students\?tab=demand$/);
  await page.goto("/board");
  await page.waitForURL(/\/students$/);
  // The app shell streams, so a refusal shows the not-found page rather than a 404 status.
  await page.goto("/admin/rules");
  await expect(page.getByRole("heading", { name: "This page is out of reach." })).toBeVisible();

  await signIn(page, "SUPERVISOR", "&dept=MATH");
  await page.goto("/review");
  await page.waitForURL(/\/students$/);
  // Each staff role is sent on from the other's old page too, never to a not-found page.
  await page.goto("/counselor");
  await page.waitForURL(/\/students$/);
  await page.goto("/admin/catalog");
  await expect(page.getByRole("heading", { name: "This page is out of reach." })).toBeVisible();
});

test("students are refused the staff pages", async ({ page }) => {
  await signIn(page, "STUDENT");
  for (const path of ["/students", "/admin", "/admin/catalog", "/counselor/plans/doesnotexist123"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "This page is out of reach." })).toBeVisible();
  }
});

test("a counselor looking at a student's board is not offered the student's placement review", async ({ page }) => {
  const student = `students-viewed-${Date.now()}-${test.info().workerIndex}`;
  const response = await page.request.get(`/api/dev-login?email=${student}@example.test&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await expect(page.getByText(/^[\d.]+ of [\d.]+ credits\./)).toBeVisible();
  await page.goto("/courses/chamber-choir");
  await page.getByRole("button", { name: "Add to my board", exact: true }).click();
  await expect(page.getByText(/^On your board in/)).toBeVisible();
  await page.goto("/board");
  const tile = page.getByRole("group", { name: /grade$/ }).getByRole("button", { name: /^Chamber Choir, / });
  await tile.click();
  await expect(page.getByRole("dialog", { name: "Chamber Choir" }).getByRole("button", { name: "Ask for a placement review", exact: true })).toBeVisible();
  await page.getByRole("dialog", { name: "Chamber Choir" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("region", { name: "Review", exact: true }).getByRole("button", { name: "Send for review", exact: true }).click();
  await expect(page.getByText("In review", { exact: true })).toBeVisible();

  await signIn(page, "COUNSELOR");
  await page.goto("/students");
  await page.getByRole("link", { name: new RegExp(`^${student} sent`) }).click();
  await expect(page).toHaveURL(/\/counselor\/plans\/[^/]+$/);
  await page.getByRole("group", { name: /grade$/ }).getByRole("button", { name: /^Chamber Choir, / }).click();
  const sheet = page.getByRole("dialog", { name: "Chamber Choir" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Ask for a placement review", exact: true })).toHaveCount(0);
});

test("a counselor reviewing a student's board never receives the student's grades", async ({ page }) => {
  const student = `students-graded-${Date.now()}-${test.info().workerIndex}`;
  const response = await page.request.get(`/api/dev-login?email=${student}@example.test&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  await page.goto("/board");
  await page.getByRole("button", { name: "Start your board", exact: true }).click();
  await page.getByRole("button", { name: "Add a class", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Add a course" });
  await dialog.getByRole("combobox", { name: "Grade to add to", exact: true }).selectOption("9");
  await dialog.getByRole("textbox", { name: "Search courses", exact: true }).fill("English I");
  await dialog.getByRole("listitem").filter({ has: page.getByText("English I", { exact: true }) }).getByRole("button", { name: "Add", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "Added English I to 9th grade" })).toBeVisible();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();

  const tile = page.getByRole("group", { name: "English, 9th grade", exact: true }).getByRole("button", { name: /^English I, / });
  await tile.click();
  const sheet = page.getByRole("dialog", { name: "English I" });
  await sheet.getByRole("combobox", { name: "Status", exact: true }).selectOption("COMPLETED");
  await sheet.getByRole("button", { name: "Show grades", exact: true }).click();
  // The sheet ignores a pick made while the status save is still in flight, so pick until it sticks.
  const grade = sheet.getByRole("combobox", { name: "Grade you got", exact: true });
  await expect(async () => {
    await grade.selectOption("B_MINUS");
    await expect(grade).toHaveValue("B_MINUS", { timeout: 1000 });
  }).toPass();
  await sheet.getByRole("button", { name: "Close", exact: true }).click();
  await expect(tile).toContainText("Done, B-");
  // The Board is editable again once the save has landed. Reloading sooner would race it.
  await expect(page.getByRole("button", { name: "Add a class", exact: true })).toBeEnabled();

  // The student still reads their own grade after a reload: it was sealed, stored, and opened again.
  await page.reload();
  await page.getByRole("button", { name: "Show grades", exact: true }).click();
  await expect(tile).toContainText("Done, B-");
  // The page data carries the grade for its owner. The same pattern must find nothing for the counselor below.
  const gradeInData = /grade\\*":\\*"B_MINUS/;
  expect(await page.content()).toMatch(gradeInData);
  await page.getByRole("region", { name: "Review", exact: true }).getByRole("button", { name: "Send for review", exact: true }).click();
  await expect(page.getByText("In review", { exact: true })).toBeVisible();

  // The counselor sees the class as done, and no grade anywhere in what the server sent: not on the tile,
  // not in the page data, and not as sealed text.
  await signIn(page, "COUNSELOR");
  await page.goto("/students");
  await page.getByRole("link", { name: new RegExp(`^${student} sent`) }).click();
  await expect(page).toHaveURL(/\/counselor\/plans\/[^/]+$/);
  const theirs = page.getByRole("group", { name: "English, 9th grade", exact: true }).getByRole("button", { name: /^English I, / });
  await expect(theirs).toContainText("Done");
  await expect(theirs).not.toContainText("B-");
  const html = await page.content();
  expect(html).not.toMatch(gradeInData);
  expect(html).not.toMatch(/gv1\./);
});

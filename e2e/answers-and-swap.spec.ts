import { expect, test } from "./fixtures";

// An 8th grader reports a strong English grade, swaps the starter draft's English for Honors, swaps another
// pre-filled class by hand, and changes the onboarding answers later from the Board. The account is synthetic.

test("an 8th grader swaps pre-filled classes and changes their answers from the board", async ({ page }) => {
  const email = `answers-swap-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT&onboarding=1`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/onboarding");
  await page.getByRole("checkbox", { name: "I am 13 or older", exact: true }).check();
  await page.getByRole("button", { name: "8th", exact: true }).click();
  await page.getByRole("checkbox", { name: "I have read the privacy policy and terms and I agree.", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Skip", exact: true }).click();

  await page.getByRole("combobox", { name: "Math in 8th grade", exact: true }).selectOption("ALGEBRA_I");
  await page.getByRole("combobox", { name: "English grade", exact: true }).selectOption("A");
  await page.getByRole("checkbox", { name: "I'm answering honestly", exact: true }).check();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("textbox", { name: "Intended major or career", exact: true }).fill("nursing");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.getByRole("button", { name: "Open my board", exact: true }).click();
  await page.waitForURL(/\/board\?tour=1$/);

  // The reported A in English puts Honors one tap away from the pre-filled class.
  const english = page.getByRole("group", { name: "English, 9th grade", exact: true });
  await english.getByRole("button", { name: /^English I, / }).click();
  const sheet = page.getByRole("dialog", { name: "English I", exact: true });
  await expect(sheet.getByText("A higher level you could take", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Swap English I for Honors English I", exact: true }).click();
  await expect(english.getByRole("button", { name: /^Honors English I, / })).toBeVisible();
  await expect(english.getByRole("button", { name: /^English I, / })).toHaveCount(0);

  // No history grade was reported, so there is no shortcut, but any planned class can still be swapped by hand.
  const social = page.getByRole("group", { name: "Social studies, 9th grade", exact: true });
  await social.getByRole("button", { name: /^World History, / }).click();
  const history = page.getByRole("dialog", { name: "World History", exact: true });
  await expect(history.getByText("A higher level you could take", { exact: true })).toHaveCount(0);
  await history.getByRole("button", { name: "Swap for another class", exact: true }).click();
  const list = page.getByRole("dialog", { name: "Swap World History", exact: true });
  await list.getByRole("button", { name: "Swap for Honors World History", exact: true }).click();
  await expect(social.getByRole("button", { name: /^Honors World History, / })).toBeVisible();
  await expect(social.getByRole("button", { name: /^World History, / })).toHaveCount(0);

  // The onboarding answers open from the board, hold what was entered, and can be changed.
  await page.reload();
  await expect(page.getByRole("group", { name: "English, 9th grade", exact: true }).getByRole("button", { name: /^Honors English I, / })).toBeVisible();
  await page.getByRole("button", { name: "My answers", exact: true }).click();
  const answers = page.getByRole("dialog").filter({ hasText: "Before high school" });
  await expect(answers.getByRole("textbox", { name: "Intended major or career", exact: true })).toHaveValue("nursing");
  await expect(answers.getByRole("combobox", { name: "English grade", exact: true })).toHaveValue("A");
  await answers.getByRole("textbox", { name: "Intended major or career", exact: true }).fill("engineering");
  await answers.getByRole("combobox", { name: "Science grade", exact: true }).selectOption("A_MINUS");
  await answers.getByRole("button", { name: "Save and see suggestions", exact: true }).click();
  await expect(answers).toBeHidden();

  // The new science grade now offers a higher level for the pre-filled Biology.
  await page.getByRole("group", { name: "Science, 9th grade", exact: true }).getByRole("button", { name: /^Biology, / }).click();
  await expect(page.getByRole("dialog", { name: "Biology", exact: true }).getByText("A higher level you could take", { exact: true })).toBeVisible();
  await page.getByRole("dialog", { name: "Biology", exact: true }).getByRole("button", { name: "Close", exact: true }).click();

  await page.reload();
  await page.getByRole("button", { name: "My answers", exact: true }).click();
  const again = page.getByRole("dialog").filter({ hasText: "Before high school" });
  await expect(again.getByRole("textbox", { name: "Intended major or career", exact: true })).toHaveValue("engineering");
  await expect(again.getByRole("combobox", { name: "Science grade", exact: true })).toHaveValue("A_MINUS");
});

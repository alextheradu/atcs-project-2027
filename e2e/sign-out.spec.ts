import { expect, test } from "./fixtures";

// Computers at school are shared. Next keeps recent pages mounted but hidden (Activity), so signing out has to
// load a fresh document: nothing the last student saw or typed may stay in the page or come back with Back.

test("signing out leaves nothing of the last student's pages behind", async ({ page }) => {
  const email = `sign-out-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/courses");
  await page.getByLabel("Search").fill("private draft text");
  await page.evaluate(() => { (window as unknown as { signedInDocument: boolean }).signedInDocument = true; });
  await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Board" }).click();
  await page.waitForURL(/\/board/);

  // An unsaved draft, the way an editor stores one, plus a key that is not a draft.
  await page.evaluate(() => {
    sessionStorage.setItem("pascack:draft:v1:someone:appeal:1:answers", JSON.stringify({ version: 1, base: "", value: "private answer" }));
    sessionStorage.setItem("unrelated", "kept");
  });

  await page.getByRole("button", { name: email.split("@")[0], exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");

  // Unsaved drafts do not stay in the tab's storage for the next person.
  expect(await page.evaluate(() => Object.keys(sessionStorage))).toEqual(["unrelated"]);

  // A fresh document: the old JavaScript memory and the hidden pages are gone.
  expect(await page.evaluate(() => (window as unknown as { signedInDocument?: boolean }).signedInDocument ?? false)).toBe(false);
  await expect(page.locator("input[name=q]")).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);

  await page.goBack();
  await expect(page.locator("input[name=q]").filter({ visible: true })).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);

  // The session itself is over, not only the page.
  await page.goto("/board");
  await expect(page).not.toHaveURL(/\/board/);
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
});

test("a failed sign-out says so, keeps the session, and the retry signs out", async ({ page }) => {
  const email = `sign-out-retry-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/board");
  // Fail only the first server action call, the way a dropped connection would.
  let failed = false;
  await page.route("**/*", (route) => {
    const isAction = route.request().method() === "POST" && !!route.request().headers()["next-action"];
    if (isAction && !failed) { failed = true; return route.abort("failed"); }
    return route.continue();
  });
  await page.getByRole("button", { name: email.split("@")[0], exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Could not sign out. You are still signed in." })).toBeVisible();
  await expect(page).toHaveURL(/\/board/);

  await page.getByRole("button", { name: "Try signing out again", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await page.unroute("**/*");

  await page.goto("/board");
  await expect(page).not.toHaveURL(/\/board/);
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
});

test("when the session ends some other way, the sign-in page clears the tab", async ({ page }) => {
  const email = `session-ended-${Date.now()}-${test.info().workerIndex}@example.test`;
  const response = await page.request.get(`/api/dev-login?email=${email}&role=STUDENT`);
  test.skip(response.status() === 404, "Requires DEV_AUTH=true outside production.");
  expect(response.ok()).toBeTruthy();

  await page.goto("/courses");
  await page.getByLabel("Search").fill("private draft text");
  await page.getByRole("navigation", { name: "Main" }).filter({ visible: true }).getByRole("link", { name: "Board" }).click();
  await page.waitForURL(/\/board/);
  await page.evaluate(() => sessionStorage.setItem("pascack:draft:v1:someone:appeal:1:answers", JSON.stringify({ version: 1, base: "", value: "private answer" })));

  // The session expires or an admin deletes the account: the next page the student opens sends them to sign in.
  await page.context().clearCookies();
  await page.getByRole("button", { name: email.split("@")[0], exact: true }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
  await expect(page.locator("input[name=q]")).toHaveCount(0);
  await expect(page.getByText(email)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => Object.keys(sessionStorage).filter((k) => k.startsWith("pascack:draft:")))).toEqual([]);
});

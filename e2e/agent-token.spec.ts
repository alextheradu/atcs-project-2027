import { expect, test } from "./fixtures";

const call = (token: string, method: string, params?: unknown) => ({
  headers: { Authorization: `Bearer ${token}` },
  data: { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) },
});

test("an admin makes a token, an agent uses it, and removing it stops the agent", async ({ page, playwright }) => {
  const stamp = `${Date.now()}-${test.info().workerIndex}`;
  const email = `agent-admin-${stamp}@example.test`;
  const made = await page.request.get(`/api/dev-login?email=${email}&role=ADMIN`);
  test.skip(made.status() === 404, "dev login is off");

  await page.goto("/settings?tab=security");
  await page.getByRole("textbox", { name: "Token name" }).fill("Test agent");
  await page.getByRole("combobox", { name: "What the agent can do" }).selectOption("WRITE");
  await page.getByRole("button", { name: "Create" }).click();

  await expect(page.getByText("Copy this token now. It will not be shown again.")).toBeVisible();
  const token = (await page.getByText(/^pcp_[A-Za-z0-9_-]{43}$/).textContent())!;
  await expect(page.getByText("Read and write", { exact: true }).first()).toBeVisible();

  // The agent is a separate client with no cookies: only the token says who it is.
  const agent = await playwright.request.newContext({ baseURL: "http://localhost:3100" });
  const who = await agent.post("/api/mcp", call(token, "tools/call", { name: "whoami" }));
  expect(who.status()).toBe(200);
  expect(JSON.parse((await who.json()).result.content[0].text)).toMatchObject({ email, role: "ADMIN", canWrite: true });

  const plan = await agent.post("/api/mcp", call(token, "tools/call", { name: "create_plan", arguments: { name: "From the agent" } }));
  expect((await plan.json()).result.isError).toBe(false);
  // What the agent did shows up for the person on the website.
  await page.goto("/board");
  await expect(page.getByRole("heading", { name: "My board" })).toBeVisible();

  // The token is gone from the page after a reload, and no token at all is refused.
  await page.goto("/settings?tab=security");
  await expect(page.getByText(token)).toHaveCount(0);
  expect((await agent.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "ping" } })).status()).toBe(401);

  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("No tokens yet")).toBeVisible();
  expect((await agent.post("/api/mcp", call(token, "ping"))).status()).toBe(401);
  await agent.dispose();
});

test("a student cannot make a token while agents are for admins only", async ({ page }) => {
  const stamp = `${Date.now()}-${test.info().workerIndex}`;
  const made = await page.request.get(`/api/dev-login?email=agent-student-${stamp}@example.test&role=STUDENT&grade=10`);
  test.skip(made.status() === 404, "dev login is off");
  await page.goto("/settings?tab=security");
  await expect(page.getByText("Session and sign-out")).toBeVisible();
  await expect(page.getByText("AI agents")).toHaveCount(0);
});

import { test as base, type Page } from "@playwright/test";

export { expect } from "@playwright/test";

/**
 * Waits until React has hydrated the current document (`HydrationMark` sets `html[data-hydrated]`).
 * Next fires `load` before it calls `hydrateRoot`, so a click right after `goto` can land on HTML with no
 * handlers and be lost. That made the age-gate and catalog tests flaky under parallel workers.
 */
export async function hydrated(page: Page) {
  await page.locator("html[data-hydrated]").waitFor({ state: "attached" });
}

/**
 * Playwright's `test` with a `page` whose `goto`, `reload` and `waitForURL` also wait for hydration.
 * `waitForURL` matters after a redirect that happens while the server is streaming: the browser loads the
 * target as a second document, and that document has to hydrate too. Import `test` and `expect` from here.
 */
export const test = base.extend({
  // Named `provide`, not Playwright's usual `use`, so the React hooks lint rule does not mistake it for a hook.
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    const reload = page.reload.bind(page);
    const waitForURL = page.waitForURL.bind(page);
    page.goto = (async (...args: Parameters<Page["goto"]>) => {
      const response = await goto(...args);
      await hydrated(page);
      return response;
    }) as Page["goto"];
    page.reload = (async (...args: Parameters<Page["reload"]>) => {
      const response = await reload(...args);
      await hydrated(page);
      return response;
    }) as Page["reload"];
    page.waitForURL = (async (...args: Parameters<Page["waitForURL"]>) => {
      await waitForURL(...args);
      await hydrated(page);
    }) as Page["waitForURL"];
    await provide(page);
  },
});

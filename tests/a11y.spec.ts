// Accessibility gate for current student surfaces in both themes.
// Run: npx playwright test tests/a11y.spec.ts --project=chromium --workers=1

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

import { openQaSession } from "./helpers/qa";

const ROUTES = [
  "/dashboard",
  "/assignments",
  "/classes",
  "/study-artifacts",
  "/calendar",
  "/settings",
] as const;

// Each test resets its own scenario. A failed page must not skip the remaining checks.
test.describe.configure({ mode: "default" });

async function setTheme(page: Page, theme: "light" | "dark") {
  await page.addInitScript((value) => {
    window.localStorage.setItem("diana_theme", value);
  }, theme);
}

async function expectNoBlockingViolations(page: Page, label: string) {
  await expect(page).toHaveTitle(/Tutoring Academy/);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
    .analyze();
  const blocking = results.violations.filter(
    (violation) =>
      violation.impact === "serious" || violation.impact === "critical",
  );

  expect(
    blocking.map(
      (violation) =>
        `${violation.id}: ${violation.help} (${violation.nodes.length} nodes: ${violation.nodes
          .map((node) => node.target.join(" "))
          .join(", ")})`,
    ),
    `serious/critical a11y violations on ${label}`,
  ).toEqual([]);
}

for (const theme of ["light", "dark"] as const) {
  for (const route of ROUTES) {
    test(`axe ${theme} ${route}`, async ({ page }) => {
      test.setTimeout(60_000);
      await openQaSession(page, { scenario: "assignment-detail:default" });
      await setTheme(page, theme);
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);

      await expectNoBlockingViolations(page, `${theme} ${route}`);
    });
  }

  test(`axe ${theme} assignment workspace`, async ({ page }) => {
    test.setTimeout(60_000);
    await openQaSession(page, { scenario: "assignment-detail:default" });
    await setTheme(page, theme);
    await page.goto("/assignments", { waitUntil: "domcontentloaded" });
    await page.getByRole("link", { name: /Identity quote response/ }).click();
    await expect(page).toHaveURL(/\/assignments\/[0-9a-f-]+\/workspace$/u, { timeout: 30_000 });

    await expect(page.getByRole("region", { name: "Student work" })).toBeVisible();
    await expect(page).toHaveTitle("Homework workspace | Tutoring Academy");
    await expectNoBlockingViolations(page, `${theme} assignment workspace`);
  });

  test(`axe ${theme} practice test session`, async ({ page }) => {
    test.setTimeout(60_000);
    await openQaSession(page, { scenario: "practice-test-session:default" });
    await setTheme(page, theme);
    await page.goto("/study-artifacts", { waitUntil: "domcontentloaded" });
    await page.getByRole("tabpanel", { name: /Identity study guide/ })
      .getByRole("link", { name: "Open quiz" }).click();
    await expect(page).toHaveURL(/\/study-artifacts\/[0-9a-f-]+$/u);

    await expect(page).toHaveTitle("Saved practice | Tutoring Academy");
    await expectNoBlockingViolations(page, `${theme} practice test session`);
  });
}

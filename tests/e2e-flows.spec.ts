// End-to-end user flows against the local deterministic QA bootstrap.
// Run: npm run test:e2e

import { expect, test } from "@playwright/test";

import { openQaSession } from "./helpers/qa";

test("new student completes the current onboarding challenge", async ({ page }) => {
  test.setTimeout(120_000);

  await openQaSession(page, { variant: "onboarding" });
  const reset = await page.goto("/api/qa/reset-onboarding", {
    waitUntil: "networkidle",
  });
  expect(reset?.ok()).toBe(true);

  await page.goto("/dashboard", { waitUntil: "domcontentloaded" });
  await page.waitForURL(/\/onboarding$/u, { timeout: 30_000 });

  await expect(page.getByRole("heading", { name: "Make it yours" })).toBeVisible();
  const hurdle = page.getByRole("radio", { name: "Complex Concepts" });
  await hurdle.click();
  await expect(hurdle).toHaveAttribute("aria-checked", "true");
  const schedule = page.getByRole("radio", { name: "Morning" });
  await schedule.click();
  await expect(schedule).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Connect your school" })).toBeVisible();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL(/\/dashboard$/u, { timeout: 30_000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/dashboard$/u);
  await expect(page.getByRole("navigation", { name: "Primary" })
    .getByRole("link", { name: "Work", exact: true })).toBeVisible();
});

test("settings exposes the current profile and accessibility workspace", async ({ page }) => {
  test.setTimeout(60_000);
  await openQaSession(page);

  await page.goto("/settings", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();

  await page.getByRole("link", { name: "Appearance", exact: true }).click();
  await expect(page).toHaveURL(/section=appearance/u);
  await expect(page.getByRole("heading", { name: "Appearance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your school look" })).toBeVisible();

  await page.getByRole("link", { name: "Accessibility", exact: true }).click();
  await expect(page).toHaveURL(/section=accessibility/u);
  await expect(
    page.getByRole("heading", { name: "Accessibility", level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel("Reading font", { exact: true })).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`withdrawing permission survives a stale profile save at ${width}px`, async ({ page, context }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1000 });
    await openQaSession(page);
    await page.goto("/settings", { waitUntil: "domcontentloaded" });
    const permission = page.getByRole("checkbox", { name: /parent or guardian/ });
    const coaching = page.getByRole("checkbox", { name: /AI coaching/ });
    const save = page.getByRole("button", { name: "Save settings" });
    await expect(permission).toBeChecked();
    await expect(coaching).toBeChecked();

    const olderTab = await context.newPage();
    await olderTab.goto("/settings", { waitUntil: "domcontentloaded" });
    await expect(olderTab.getByRole("checkbox", { name: /AI coaching/ })).toBeChecked();
    await permission.uncheck();
    await expect(coaching).toBeDisabled();
    await expect(coaching).not.toBeChecked();
    await save.click();
    await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();

    await olderTab.getByRole("textbox", { name: "Display name" }).fill("Academy Beta Student");
    await olderTab.getByRole("button", { name: "Save settings" }).click();
    await expect(olderTab.getByText("Settings saved.", { exact: true })).toBeVisible();
    await olderTab.close();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(permission).not.toBeChecked();
    await expect(coaching).toBeDisabled();
    await expect(coaching).not.toBeChecked();

    // Restoring permission alone must leave the student's coaching choice off.
    await permission.check();
    await save.click();
    await expect(page.getByText("Settings saved.", { exact: true })).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(permission).toBeChecked();
    await expect(coaching).toBeEnabled();
    await expect(coaching).not.toBeChecked();
  });
}

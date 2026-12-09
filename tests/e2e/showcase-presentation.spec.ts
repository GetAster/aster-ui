// The showcase's worked examples of status flags, column hints, grid sparklines, tooltips and the
// line-chart recipe, each in a page that uses it for real.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

async function finance(page: Page, query = "") {
  await page.goto(`/playground/finance.html${query}`);
  await expect(page.locator(".invoice-row")).toHaveCount(4);
}
const accounts = async (page: Page) => {
  await page.getByRole("tab", { name: "Chart of accounts" }).click();
  await expect(page.locator(".account-balance aster-sparkline").first()).toBeVisible();
};
const trend = (page: Page, code: string) => page.locator(`aster-grid .aster-grid-row:has-text("${code}") aster-sparkline [role=img]`);

test("invoice and entry statuses are flags beside their words, with a reason where one helps", async ({ page }) => {
  await finance(page);
  const overdue = page.locator(".invoice-row", { hasText: "INV-1043" });
  // The word is the status; the flag beside it is hidden from assistive technology and takes no focus in the list.
  await expect(overdue.locator("aster-status-icon")).toHaveJSProperty("status", "error");
  await expect(overdue.locator(".aster-status-icon")).toHaveAttribute("aria-hidden", "true");
  await expect(overdue.locator(".aster-status-icon")).not.toHaveAttribute("tabindex");
  await overdue.click();
  const flag = page.locator(".paper-head .aster-status-icon");
  await expect(flag).toHaveAccessibleDescription("Due 28 Oct 2026 and not paid.");
  await flag.hover();
  await expect(page.getByRole("tooltip", { name: "Due 28 Oct 2026 and not paid." })).toBeVisible();
  await page.locator(".invoice-row", { hasText: "INV-1041" }).click();
  await expect(page.locator(".paper-head aster-status-icon")).toHaveJSProperty("status", "ok");
  await expect(page.locator(".paper-head .aster-status-icon")).not.toHaveAttribute("tabindex");

  await page.getByRole("tab", { name: "Journal" }).click();
  await page.locator('[role="tabpanel"]:not([hidden]) .invoice-row', { hasText: "JE-0008" }).click();
  await expect(page.locator(".journal-head .aster-status-icon")).toHaveAccessibleDescription("Not posted yet, so account balances don't include it.");
});

test("each balance carries its month-end trend, and the column says what a balance is", async ({ page }) => {
  await finance(page);
  await accounts(page);
  await expect(trend(page, "1110")).toHaveAccessibleName("Bank account, month-end balance January to November, from £45,200 to £41,351, low £41,351, high £45,200");
  // An account with no posted lines has no trend to draw.
  await expect(trend(page, "2110")).toHaveAccessibleName(/Accounts payable, month-end balance January to November, no postings/);
  const header = page.locator('aster-grid .aster-grid-header[data-field="balance"] .aster-grid-sort');
  await expect(header).toHaveAccessibleDescription(/^Posted debits less credits, on the account's normal side/);
  await header.hover();
  await expect(page.getByRole("tooltip")).toContainText("with its balance at each month end");
});

test("posting an invoice moves the trends with the balances", async ({ page }) => {
  await finance(page);
  await accounts(page);
  await expect(trend(page, "4100")).toHaveAccessibleName(/from £0 to £6,000,/);
  await page.getByRole("tab", { name: "Invoices" }).click();
  await page.locator(".invoice-row", { hasText: "INV-1042" }).click();
  await page.getByRole("button", { name: "Post to ledger" }).click();
  await expect(page.locator(".aster-toast")).toContainText("Posted INV-1042");
  await page.getByRole("tab", { name: "Chart of accounts" }).click();
  // The entry is dated today, so the trend gains a month and ends at the new balance.
  await expect(trend(page, "4100")).toHaveAccessibleName(/to December, from £0 to £11,825\.50,/);
});

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} chart of accounts at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await finance(page, `?theme=${theme}&scheme=${scheme}`);
      await accounts(page);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator("aster-grid.finance-grid")).toHaveScreenshot(`finance-accounts-${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).include("aster-grid.finance-grid").analyze();
      expect(accessibility.violations).toEqual([]);
    });
  }
}

test("forced colours keep the trend and the status flags visible", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1000, height: 900 });
  await finance(page);
  await expect(page.locator(".invoice-list, .finance-list").first()).toHaveScreenshot("finance-invoice-list-forced.png", { animations: "disabled", maxDiffPixels: 20 });
  await accounts(page);
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator("aster-grid.finance-grid")).toHaveScreenshot("finance-accounts-forced.png", { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
});

test("time entries flag submitted and approved status, and billable has a hint", async ({ page }) => {
  await page.goto("/?memory#time");
  const grid = page.locator("aster-grid.time-grid");
  await expect(grid.locator(".aster-grid-row[data-key]").first()).toBeVisible();
  const flag = (status: string) => grid.getByRole("gridcell", { name: status, exact: true }).first().locator(".aster-status-icon");
  await expect(flag("Submitted")).toHaveAttribute("data-status", "pending");
  await expect(flag("Approved")).toHaveAttribute("data-status", "ok");
  await expect(flag("Draft")).toHaveCount(0);
  await expect(grid.locator('.aster-grid-header[data-field="billable"] .aster-grid-sort')).toHaveAccessibleDescription(/^Billable time is charged to the project's client/);
});

const tooltips = async (page: Page, query = "") => {
  await page.goto(`/playground/control-states.html${query}`);
  await expect(page.locator("#tooltips")).toHaveAttribute("data-ready", "true");
};

test("tooltips describe their triggers and show on focus and hover", async ({ page }) => {
  await tooltips(page);
  const figure = page.locator("#tooltips .tooltip-figure");
  await expect(figure).toHaveAccessibleDescription("Actual less budget, in thousands of pounds");
  await figure.focus();
  await expect(page.getByRole("tooltip", { name: "Actual less budget, in thousands of pounds" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toBeHidden();
  // The cut-off name is whole in its hint; the breakdown is markup, still one description.
  await page.locator("#tooltips .tooltip-name").hover();
  await expect(page.getByRole("tooltip", { name: "Spring launch campaign for the northern region" })).toBeVisible();
  await expect(page.locator("#tooltips .tooltip-spent")).toHaveAccessibleDescription("Budget £40,000 · Actual £28,000 · 70% used");
});

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  test(`${theme} ${scheme} tooltip samples`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await tooltips(page, `?theme=${theme}&scheme=${scheme}`);
    await page.evaluate(() => document.fonts.ready);
    await page.locator("#tooltips .tooltip-name").focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    // Firefox lays out Harbour's ui-rounded glyphs differently from run to run, so the image is compared elsewhere only.
    if (!(browserName === "firefox" && theme === "harbour")) await expect(page).toHaveScreenshot(`tooltip-samples-${theme}-${scheme}.png`, { clip: await page.locator("#tooltips").evaluate(el => {
      const box = el.getBoundingClientRect();
      // Ends at the section's edge, so a section added below doesn't enter the image.
      const y = Math.max(0, box.y - 8);
      return { x: 0, y, width: innerWidth, height: box.bottom - y };
    }), animations: "disabled", caret: "hide", maxDiffPixels: 20 });
    const accessibility = await new AxeBuilder({ page }).include("#tooltips").analyze();
    expect(accessibility.violations).toEqual([]);
  });
}

test("the running-cost line waits for the whole range and leaves a gap for the missing day", async ({ page }) => {
  await page.goto("/playground/components.html");
  const chart = page.locator("#daily-cost");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart.locator("svg").first()).toBeVisible({ timeout: 15000 });
  const rows = chart.locator("tbody tr");
  await expect(rows).toHaveCount(30);
  await expect(rows.first()).toContainText("2026-11-06");
  await expect(rows.last()).toContainText("2026-12-05");
  await expect(chart.locator("tbody tr", { hasText: "2026-11-20" })).toContainText("No reading");
});

for (const scheme of ["light", "dark"]) {
  test(`running-cost chart, ${scheme}`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "canvas text differs by engine");
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/playground/components.html?scheme=${scheme}`);
    const chart = page.locator("#daily-cost");
    await chart.scrollIntoViewIfNeeded();
    await expect(chart.locator("svg").first()).toBeVisible({ timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await expect(chart).toHaveScreenshot(`running-cost-${scheme}.png`, { animations: "disabled", maxDiffPixels: 60 });
  });
}

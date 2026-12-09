// The sparkline on its own and in a grid cell.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

const spark = (page: import("@playwright/test").Page, name: string) => page.locator("#sparklines").getByRole("img", { name: new RegExp(`^${name}, `) });

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} sparklines at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/playground/control-states.html?theme=${theme}&scheme=${scheme}`);
      const sparklines = page.locator("#sparklines");
      await expect(sparklines).toHaveAttribute("data-ready", "true");
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(sparklines).toHaveScreenshot(`sparklines-${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).include("#sparklines").analyze();
      expect(accessibility.violations).toEqual([]);
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      const lines = await sparklines.locator(".aster-sparkline-line").evaluateAll(els => [...new Set(els.map(el => getComputedStyle(el).stroke))]);
      expect(lines).toHaveLength(1);
      expect(await sparklines.locator(".aster-sparkline-area").first().evaluate(el => getComputedStyle(el).fill)).toBe("none");
    });
  }
}

test("a sparkline is one image named by its first, last, low and high values", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#sparklines")).toHaveAttribute("data-ready", "true");
  await expect(spark(page, "Revenue")).toHaveAttribute("aria-label", "Revenue, from 12 to 21, low 12, high 21");
  await expect(spark(page, "Uptime")).toHaveAttribute("aria-label", "Uptime, from 99.9 to 99.96, low 99.7, high 99.96, reference 99.9");
  await expect(spark(page, "New region")).toHaveAttribute("aria-label", "New region, 5");
  await expect(spark(page, "Not reported")).toHaveAttribute("aria-label", "Not reported, No data");
  await expect(spark(page, "Cash balance")).toHaveAttribute("aria-label", "Cash balance, from £1,200 to £2,100, low −£400, high £2,100, reference £0");
  // The drawing is hidden; the image is the only thing read.
  await expect(spark(page, "Revenue").locator("svg")).toHaveAttribute("aria-hidden", "true");

  // trend reads direction: churn falling is good, tickets rising is bad.
  await expect(spark(page, "Revenue")).toHaveAttribute("data-tone", "positive");
  await expect(spark(page, "Churn")).toHaveAttribute("data-tone", "positive");
  await expect(spark(page, "Open tickets")).toHaveAttribute("data-tone", "negative");
  await expect(spark(page, "Uptime")).toHaveAttribute("data-tone", "neutral");

  // A gap breaks the line into two runs; marks follow the marks option.
  expect((await spark(page, "Uptime").locator(".aster-sparkline-line").getAttribute("d"))!.match(/M/g)).toHaveLength(2);
  await expect(spark(page, "Revenue").locator(".aster-sparkline-mark")).toHaveCount(1);
  await expect(spark(page, "Churn").locator(".aster-sparkline-mark")).toHaveCount(3);
  await expect(spark(page, "Not reported").locator("path")).toHaveCount(0);

  // Strokes keep their pixel width however wide the drawing is stretched.
  const widths = await page.locator("#sparklines .aster-sparkline-line").evaluateAll(els => [...new Set(els.map(el => getComputedStyle(el).strokeWidth))]);
  expect(widths).toEqual(["1.5px"]);
  const dot = await spark(page, "Cash balance").locator('[data-mark="last"]').evaluate(el => { const r = el.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  expect(dot[0]).toBe(dot[1]);

  // Properties redraw in place; mistakes are refused by name.
  const result = await page.evaluate(() => {
    const el = document.querySelector("#sparkline-table aster-sparkline") as HTMLElement & Record<string, unknown>;
    el.values = [3, 2, 1];
    const errors: string[] = [];
    for (const [key, value] of [["values", [1, "x"]], ["kind", "bars"], ["tone", "accent"], ["marks", { first: true }], ["reference", Number.NaN]] as const) {
      try { el[key] = value; } catch (e) { errors.push(`${(e as Error).name}: ${(e as Error).message}`); }
    }
    return errors;
  });
  expect(result).toEqual([
    "TypeError: values[1] must be a finite number, numeric text or null",
    'TypeError: kind must be "line" or "area"',
    "TypeError: tone must be one of neutral, positive, caution, negative, trend",
    "TypeError: marks.first is not a mark; use last, min or max",
    "TypeError: reference must be a finite number",
  ]);
  await expect(spark(page, "Revenue")).toHaveAttribute("aria-label", "Revenue, from 3 to 1, low 1, high 3");
  await expect(spark(page, "Revenue")).toHaveAttribute("data-tone", "negative");
});

const FIXTURE = {
  metadata: {
    $Version: "4.01",
    $EntityContainer: "Test.Container",
    Test: {
      Account: {
        $Kind: "EntityType",
        $Key: ["id"],
        id: { $Type: "Edm.Int32", "@Core.Computed": true },
        name: {},
        balance: { $Type: "Edm.Decimal", $Precision: 12, $Scale: 2 },
      },
      Container: { $Kind: "EntityContainer", Accounts: { $Collection: true, $Type: "Test.Account" } },
    },
  },
  data: {
    Accounts: [
      { id: 1, name: "Operating", balance: 2100 },
      { id: 2, name: "Payroll", balance: 400 },
    ],
  },
};

test("a field presentation display draws a sparkline in a grid cell that fits the row", async ({ page }) => {
  await page.goto("/playground/composition.html");
  await page.evaluate(async (fixture) => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const mock = await mockLib.createMockService({ ...fixture, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await lib.DataContext.connect(mock.transport);
    const history: Record<string, number[]> = { "1": [1200, 900, 1500, 2100], "2": [800, 700, 500, 400] };
    const grid = document.createElement("aster-grid") as HTMLElement & Record<string, unknown>;
    grid.id = "accounts";
    grid.ctx = ctx;
    grid.set = "Accounts";
    grid.label = "Accounts";
    grid.style.cssText = "display:block; height:200px; width:600px;";
    grid.fieldPresentation = { fields: { balance: { display: ({ entity, value }: { entity: Record<string, unknown>; value: unknown }) => {
      const line = document.createElement("aster-sparkline") as HTMLElement & Record<string, unknown>;
      Object.assign(line, { values: history[String(entity.id)] ?? [], tone: "trend", label: `Balance ${String(value)}` });
      return line;
    } } } };
    document.body.append(grid);
  }, FIXTURE);
  const cells = page.locator("#accounts .aster-grid-row[data-key] aster-sparkline");
  await expect(cells).toHaveCount(2);
  const operating = page.locator("#accounts").getByRole("img", { name: /^Balance 2100/ });
  await expect(operating).toHaveAttribute("aria-label", "Balance 2100, from 1,200 to 2,100, low 900, high 2,100");
  await expect(operating).toHaveAttribute("data-tone", "positive");
  await expect(page.locator("#accounts").getByRole("img", { name: /^Balance 400/ })).toHaveAttribute("data-tone", "negative");
  const fit = await cells.first().evaluate(el => {
    const cell = el.closest(".aster-grid-cell")!.getBoundingClientRect();
    const own = el.getBoundingClientRect();
    return own.top >= cell.top && own.bottom <= cell.bottom;
  });
  expect(fit).toBe(true);
});

test("a flat series still marks its low or high point when only that mark is asked for", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#sparklines")).toHaveAttribute("data-ready", "true");
  const marks = await page.evaluate(async () => {
    const el = document.querySelector("#sparkline-table aster-sparkline") as HTMLElement & Record<string, unknown>;
    const seen: string[][] = [];
    for (const marks of [{ min: true, last: false }, { max: true, last: false }, { min: true, max: true, last: false }, { last: false }]) {
      Object.assign(el, { values: [4, 4], marks });
      await new Promise(requestAnimationFrame);
      seen.push([...el.querySelectorAll(".aster-sparkline-mark")].map(m => `${m.getAttribute("data-mark")}@${m.getAttribute("d")}`));
    }
    return seen;
  });
  expect(marks).toEqual([["min@M0 50h0"], ["max@M0 50h0"], ["min@M0 50h0"], []]);
});

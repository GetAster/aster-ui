// The status icon, on its own and as a grid value-map flag.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} status icons at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/playground/control-states.html?theme=${theme}&scheme=${scheme}`);
      const statuses = page.locator("#statuses");
      await expect(statuses).toHaveAttribute("data-ready", "true");
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await page.getByRole("img", { name: "Warning" }).and(page.locator("[tabindex]")).focus();
      // The focus ring stays; its tooltip, which sits outside this box, is closed.
      await page.keyboard.press("Escape");
      await expect(page.getByRole("tooltip")).toHaveCount(0);
      await expect(statuses).toHaveScreenshot(`statuses-${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).include("#statuses").analyze();
      expect(accessibility.violations).toEqual([]);
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      const colours = await page.locator("#status-controls .aster-status-icon").evaluateAll(els => [...new Set(els.map(el => getComputedStyle(el).color))]);
      expect(colours).toHaveLength(1);
    });
  }
}

test("a status icon is named by its word, described by its reason, and focusable only with one", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#statuses")).toHaveAttribute("data-ready", "true");
  const words = page.locator("#status-words .aster-status-icon");
  await expect(words).toHaveCount(6);
  for (const icon of await words.all()) {
    await expect(icon).toHaveAttribute("aria-hidden", "true");
    await expect(icon).not.toHaveAttribute("tabindex");
  }
  const controls = page.locator("#status-controls").getByRole("img");
  await expect(controls).toHaveCount(6);
  expect(await controls.evaluateAll(els => els.map(el => el.getAttribute("aria-label")))).toEqual(["OK", "Warning", "Error", "Information", "Pending", "Unknown"]);
  // Six different shapes: the drawn outlines differ, not only the colour.
  expect(new Set(await controls.evaluateAll(els => els.map(el => el.querySelector("svg")!.innerHTML))).size).toBe(6);

  const late = page.locator("#status-reasons").getByRole("img", { name: "Warning" });
  await expect(late).toHaveAccessibleDescription("Payment is 12 days past due");
  await expect(page.locator("#status-reasons").getByRole("img", { name: "Rejected" })).toHaveAccessibleDescription("The bank rejected the transfer");
  await late.focus();
  await expect(late).toBeFocused();
  await expect(late).toHaveCSS("outline-style", "solid");

  // Properties change the icon in place; a wrong status is refused.
  const refused = await page.evaluate(() => {
    const icon = document.querySelector("#status-reasons aster-status-icon") as HTMLElement & Record<string, unknown>;
    icon.status = "ok";
    icon.reason = "";
    try { icon.status = "danger"; return "accepted"; } catch (e) { return (e as Error).name; }
  });
  expect(refused).toBe("TypeError");
  const changed = page.locator("#status-reasons aster-status-icon").first().locator(".aster-status-icon");
  await expect(changed).toHaveAttribute("aria-label", "OK");
  await expect(changed).not.toHaveAttribute("tabindex");
});

test("a grid value map flags cells with a status icon and its reason, from JavaScript or YAML", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const diagnostics = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const authoring = lib.defineCompositeRegistry({ models: { empty: lib.defineCompositeModel({ inputs: {}, exports: {}, create: () => ({ values: {} }) }) }, components: lib.asterComponents });
    const check = (component: unknown) => authoring.diagnostics({ version: 1, name: "Flags", model: { type: "empty" }, children: { view: component }, layout: { child: "view" } }).map((d: { path: string }) => d.path);
    const metadata = { $Version: "4.01", $EntityContainer: "Test.Container", Test: {
      Invoice: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, number: {}, state: {} },
      Container: { $Kind: "EntityContainer", Invoices: { $Collection: true, $Type: "Test.Invoice" } },
    } };
    const data = { Invoices: [{ id: 1, number: "1041", state: "paid" }, { id: 2, number: "1042", state: "late" }, { id: 3, number: "1043", state: "open" }] };
    const mock = await mockLib.createMockService({ metadata, data, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await lib.DataContext.connect(mock.transport);
    const valueMap = {
      paid: { label: "Paid", status: "ok", display: "icon" },
      late: { label: "Late", tone: "caution", status: "warning", reason: "Payment is 12 days past due" },
    };
    const element = document.createElement("aster-grid") as HTMLElement & Record<string, unknown>;
    element.id = "invoices";
    element.ctx = ctx;
    element.set = "Invoices";
    element.label = "Invoices";
    element.view = lib.defaultView(ctx.schema.set("Invoices").type);
    element.presentation = { columns: { state: { valueMap } } };
    element.style.cssText = "display:block; height:240px; width:600px;";
    document.body.append(element);
    return {
      grid: check({ type: "Grid", props: { presentation: { columns: { state: { valueMap } } } } }),
      badGrid: check({ type: "Grid", props: { presentation: { columns: { state: { valueMap: { late: { label: "Late", status: "danger" } } } } } } }),
      icon: check({ type: "StatusIcon", props: { status: "warning", reason: "Late", size: "control", labels: { warning: "Late" } } }),
      badIcon: check({ type: "StatusIcon", props: { status: "danger", size: "huge" } }),
    };
  });
  expect(diagnostics.grid).toEqual([]);
  expect(diagnostics.badGrid.length).toBeGreaterThan(0);
  expect(diagnostics.icon).toEqual([]);
  expect(diagnostics.badIcon).toEqual(["definition.children.view.props.status", "definition.children.view.props.size"]);

  const row = (n: string) => page.locator("#invoices .aster-grid-row[data-key]").filter({ hasText: n });
  // An icon-only entry is named by its label; a both entry keeps its text, and its reason describes the glyph.
  await expect(row("1041").getByRole("img", { name: "Paid" })).toBeVisible();
  await expect(row("1041")).not.toContainText("Paid");
  await expect(row("1042")).toContainText("Late");
  await expect(row("1042").getByRole("img", { name: "Warning" })).toHaveAccessibleDescription("Payment is 12 days past due");
  // An unmapped value keeps its text and gets no icon.
  await expect(row("1043")).toContainText("open");
  await expect(row("1043").locator(".aster-status-icon")).toHaveCount(0);
});

test("a flagged cell is no taller than a plain one", async ({ page }) => {
  // The time entries grid sizes rows to their content, so a flag that stretched the line would show.
  for (const theme of ["lamplight", "harbour"]) {
    await page.goto(`/?memory&theme=${theme}#time`);
    const cells = page.locator("aster-grid.time-grid [role=gridcell]");
    await expect(cells.filter({ hasText: /^\s*Approved\s*$/ }).first()).toBeVisible();
    const shortest = await cells.evaluateAll(els => {
      const min = (word: string) => Math.min(...els.filter(el => el.textContent!.trim() === word).map(el => el.getBoundingClientRect().height));
      return { flagged: min("Approved"), plain: min("Draft") };
    });
    expect(shortest.flagged, theme).toBeCloseTo(shortest.plain, 1);
  }
});

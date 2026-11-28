// The engine floor: anchored overlays opened at the viewport's bottom-right
// corner must flip to stay in view and sit against their anchor, and
// platformSupport() must report nothing missing. Features can parse and still
// render wrongly, so this checks used geometry in each engine.
import { expect, test, type Page } from "@playwright/test";

/** Mounts one control in the bottom-right corner and returns what opening it needs. */
async function mount(page: Page, kind: "choice" | "picker" | "menu" | "date"): Promise<void> {
  await page.goto("/playground/first-grid.html");
  await page.evaluate(async (which) => {
    const lib = await import(`${location.origin}/lib/aster-ui.js`);
    document.body.replaceChildren();
    const corner = document.createElement("div");
    corner.id = "corner";
    corner.style.cssText = "position:fixed;right:12px;bottom:12px;width:240px";
    document.body.append(corner);
    switch (which) {
      case "choice": {
        const el = document.createElement("aster-choice") as HTMLElement & { label: string; options: unknown };
        el.label = "Status";
        el.options = ["Open", "Active", "Blocked", "Done"].map((l) => ({ value: l.toLowerCase(), label: l }));
        corner.append(el);
        break;
      }
      case "picker": {
        const metadata = {
          $Version: "4.01", $EntityContainer: "Probe.Container",
          Probe: {
            Person: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, name: { $Type: "Edm.String" } },
            Container: { $Kind: "EntityContainer", People: { $Collection: true, $Type: "Probe.Person" } },
          },
        };
        const people = ["Ada", "Grace", "Linus", "Margaret", "Edsger"].map((name, i) => ({ id: i + 1, name }));
        const ctx = await lib.DataContext.connect(async (req: { url: string }) => ({
          status: 200,
          headers: { "content-type": "application/json" },
          body: JSON.stringify(req.url === "$metadata" ? metadata : { "@odata.count": people.length, value: people }),
        }));
        const el = document.createElement("aster-picker") as HTMLElement & { label: string; options: unknown };
        el.label = "Person";
        el.options = new lib.PickerOptions(ctx, { set: "People", display: "name" });
        corner.append(el);
        break;
      }
      case "menu": {
        const button = document.createElement("button");
        button.id = "anchor";
        button.textContent = "Actions";
        const menu = document.createElement("aster-menu") as HTMLElement & { openFrom(...a: unknown[]): void };
        corner.append(button, menu);
        (window as unknown as { openMenu: () => void }).openMenu = () =>
          menu.openFrom(button, [
            { label: "Rename", run() {} }, { label: "Duplicate", run() {} },
            { kind: "separator" }, { label: "Delete", run() {} },
          ], "Actions", button);
        break;
      }
      case "date": {
        const el = document.createElement("aster-date") as HTMLElement & { label: string };
        el.label = "Due";
        corner.append(el);
        break;
      }
    }
  }, kind);
}

interface Placement {
  inView: boolean;
  above: boolean;
  gap: number;
  alignedLeft: boolean;
  wide: boolean;
}

/** Where the one open popover sits against its anchor. */
async function placement(page: Page, anchorSelector: string): Promise<Placement> {
  const popover = page.locator(":popover-open").first();
  await expect(popover).toBeVisible();
  // Placement settles over a frame or two after opening.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return page.evaluate((sel) => {
    const pop = document.querySelector(":popover-open")!.getBoundingClientRect();
    const a = document.querySelector(sel)!.getBoundingClientRect();
    return {
      inView: pop.left >= 0 && pop.top >= 0 && pop.right <= innerWidth + 0.5 && pop.bottom <= innerHeight + 0.5,
      above: pop.bottom <= a.top + 1,
      gap: a.top - pop.bottom,
      alignedLeft: Math.abs(pop.left - a.left) <= 1,
      wide: pop.width >= a.width - 1,
    };
  }, anchorSelector);
}

test("platformSupport reports a supported engine", async ({ page }) => {
  await page.goto("/playground/first-grid.html");
  const result = await page.evaluate(async () => {
    const lib = await import(`${location.origin}/lib/aster-ui.js`);
    return { first: lib.platformSupport(), again: lib.platformSupport() === lib.platformSupport() };
  });
  expect(result.first).toEqual({ supported: true, missing: [] });
  expect(result.again).toBe(true);
});

for (const [kind, open, anchor] of [
  ["choice", (p: Page) => p.getByRole("combobox", { name: "Status" }).click(), "#corner .aster-field"],
  ["picker", (p: Page) => p.getByRole("combobox", { name: "Person" }).click(), "#corner .aster-field"],
  ["date", (p: Page) => p.locator("#corner .aster-date-button").click(), "#corner .aster-field"],
] as const) {
  test(`a ${kind} list at the bottom-right corner flips above its field and stays in view`, async ({ page }) => {
    await mount(page, kind);
    await open(page);
    const p = await placement(page, anchor);
    expect(p.inView, "inside the viewport").toBe(true);
    expect(p.above, "flipped above the anchor").toBe(true);
    expect(p.gap, "against the anchor").toBeLessThanOrEqual(16);
    expect(p.gap).toBeGreaterThanOrEqual(-1);
    expect(p.alignedLeft, "aligned to the field's start edge").toBe(true);
    expect(p.wide, "at least as wide as the field").toBe(true);
  });
}

test("a menu at the bottom-right corner flips above its button and stays in view", async ({ page }) => {
  await mount(page, "menu");
  await page.evaluate(() => (window as unknown as { openMenu: () => void }).openMenu());
  const p = await placement(page, "#anchor");
  expect(p.inView, "inside the viewport").toBe(true);
  expect(p.above, "flipped above the anchor").toBe(true);
  expect(p.gap, "against the anchor").toBeLessThanOrEqual(16);
  expect(p.gap).toBeGreaterThanOrEqual(-1);
});

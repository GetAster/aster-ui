// A grid over a collection with request-only `$compute` columns.
import type { Page } from "@playwright/test";
import { expect, test, pageUrl } from "./cdp.ts";

const FIXTURE = {
  metadata: {
    $Version: "4.01",
    $EntityContainer: "Test.Container",
    Test: {
      Line: {
        $Kind: "EntityType",
        $Key: ["id"],
        id: { $Type: "Edm.Int32", "@Core.Computed": true },
        name: {},
        qty: { $Type: "Edm.Int32" },
      },
      Container: { $Kind: "EntityContainer", Lines: { $Collection: true, $Type: "Test.Line", "@AsterData.RequestCalculations": { Mode: "readers" } } },
    },
  },
  data: {
    Lines: [
      { id: 1, name: "Alpha", qty: 3 },
      { id: 2, name: "Beta", qty: 5 },
    ],
  },
};

const rows = (page: Page, id: string) => page.locator(`#${id} .aster-grid-row[data-key]`);

test("computed columns render each collection's values, not the shared store's", async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  const stored = await page.evaluate(async (fixture) => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const mock = await mockLib.createMockService({ ...fixture, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const requests = { count: 0 };
    const ctx = await lib.DataContext.connect((request: unknown) => { requests.count++; return mock.transport(request); });
    const grid = (id: string, expression: string) => {
      const collection = ctx.collection({ set: "Lines", orderBy: [{ field: "id" }], compute: [{ alias: "Double", expression, type: "Edm.Int64" }] });
      const element = document.createElement("aster-grid") as HTMLElement & Record<string, unknown>;
      element.id = id;
      element.ctx = ctx;
      element.collection = collection;
      element.label = id;
      element.style.cssText = "display:block; height:200px; width:600px;";
      element.view = lib.defaultView(collection.type);
      element.rowMenu = (entity: Record<string, unknown>) => [{ label: `Double is ${entity.Double}`, run() {} }];
      document.body.append(element);
      return collection;
    };
    const twice = grid("twice", "qty mul 2");
    const thrice = grid("thrice", "qty mul 3");
    await Promise.all([twice.ensure(0, 2), thrice.ensure(0, 2)]);
    (globalThis as any).requests = requests;
    return Object.hasOwn(ctx.store.get("Lines", "1")?.entity ?? {}, "Double");
  }, FIXTURE);

  expect(stored).toBe(false);
  const cell = async (id: string, name: string) => {
    const column = await page.locator(`#${id} .aster-grid-header[data-field="Double"]`).getAttribute("aria-colindex");
    return rows(page, id).filter({ hasText: name }).locator(`[aria-colindex="${column}"]`);
  };
  await expect(await cell("twice", "Alpha")).toHaveText("6");
  await expect(await cell("twice", "Beta")).toHaveText("10");
  await expect(await cell("thrice", "Alpha")).toHaveText("9");
  await expect(await cell("thrice", "Beta")).toHaveText("15");

  // Requests settle: two collections over one set don't refetch each other.
  const settled = await page.evaluate(() => (globalThis as any).requests.count);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (globalThis as any).requests.count)).toBe(settled);

  await (await cell("thrice", "Beta")).click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Double is 15" })).toBeVisible();
});

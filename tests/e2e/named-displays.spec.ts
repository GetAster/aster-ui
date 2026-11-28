import { test, expect, pageUrl } from "./cdp.ts";

test("named displays share related people and complete commit copying across grid and form", async ({ page }) => {
  const url = pageUrl("/playground/formatting.html");
  // Capture what the page copies; reading the system clipboard needs a permission not every engine grants.
  await page.addInitScript(() => {
    const copied: string[] = [];
    (window as unknown as { copied: string[] }).copied = copied;
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(url);
  await expect(page.locator("aster-grid .compact-person")).toHaveText("Ada Exampleada@example.com");
  await expect(page.locator("aster-form .compact-person")).toHaveText("Ada Exampleada@example.com");
  await expect(page.locator("aster-grid code")).toHaveText(["e341e8fd", "be415d7f"]);
  await expect(page.locator("aster-form code")).toHaveText("e341e8fd");
  await page.getByRole("button", { name: "Copy full commit" }).first().click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { copied: string[] }).copied.at(-1))).toBe("e341e8fd05375e9225bd3c1e6f482847c113aef0");
  expect(errors).toEqual([]);
});

test("read-only Form fills direct dependencies without stale values, lost edits or hidden data", async ({ page }) => {
  await page.goto(pageUrl("/playground/formatting.html"));
  await page.locator("aster-form .compact-person").waitFor();
  await page.evaluate(async () => {
    const libraryUrl = "/lib/aster-ui.js";
    const library = await import(libraryUrl);
    const { DataContext, ODataSource, parseCsdl, EditModel, CompositeRegistry, defineCompositeRenderer, bindFieldPresentations, keyText } = library;
    const schema = parseCsdl({ $Version: "4.01", $EntityContainer: "Test.Container", Test: {
      Ticket: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, code: {}, subject: {} },
      Container: { $Kind: "EntityContainer", Ticket: { $Collection: true, $Type: "Test.Ticket" } },
    } });
    const ctx = new DataContext(new ODataSource(schema, async () => ({ status: 200, headers: {}, body: JSON.stringify({ value: [{ id: 9, subject: "Fetched dependency", "@odata.etag": "current" }] }) })));
    const key = keyText([9]);
    ctx.store.put("Ticket", { entity: { id: 9, code: "RAW", subject: "Stale dependency" }, etag: "old" }, { kind: "fetch" });
    ctx.store.put("Ticket", { entity: { id: 9, code: "RAW" }, etag: "current" }, { kind: "fetch" }, ["id", "code"]);
    const edit = new EditModel(ctx, "Ticket", key);
    const registry = new CompositeRegistry();
    registry.renderer("direct", defineCompositeRenderer(["fieldPresentation"], ({ entity }: { entity: Record<string, unknown> }) => String(entity.subject), { dependencies: { Ticket: ["subject"] } }));
    const binding = bindFieldPresentations(ctx, { types: { Ticket: { fields: { code: { display: { renderer: "direct" } }, subject: { type: "text" } } } } }, "Ticket", registry);
    const form = document.createElement("aster-form") as HTMLElement & { model: unknown; readOnly: boolean; fieldPresentation: unknown; sections: unknown };
    form.id = "direct-dependency-form";
    form.model = edit; form.readOnly = true; form.fieldPresentation = binding.presentation;
    form.sections = [{ title: "Direct dependency", items: ["code"] }];
    document.body.append(form);
    Object.assign(window, { namedDisplayTest: { edit, ctx, key, binding } });
  });
  const form = page.locator("#direct-dependency-form");
  await expect(form).toContainText("Fetched dependency");
  await expect(form).not.toContainText("Stale dependency");
  await page.evaluate(() => (window as unknown as { namedDisplayTest: { edit: { set(name: string, value: string): void } } }).namedDisplayTest.edit.set("subject", "Unsaved dependency"));
  await expect(form).toContainText("Unsaved dependency");
  await page.evaluate(() => {
    const { ctx, key } = (window as unknown as { namedDisplayTest: { ctx: { store: { put(...args: unknown[]): void } }; key: string } }).namedDisplayTest;
    ctx.store.put("Ticket", { entity: { id: 9, subject: null }, etag: "current", hidden: new Set(["subject"]) }, { kind: "fetch" }, ["subject"]);
  });
  await expect(form).toContainText("RAW");
  await expect(form).not.toContainText("Unsaved dependency");
});

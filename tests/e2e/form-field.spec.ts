// Form and field configuration: the three layers, static defaults yielding to
// page rules, validation display and the date, switch, choice, select and
// button surfaces.
import type { Page } from "@playwright/test";
import { expect, test, pageUrl } from "./cdp.ts";
import { NOW } from "./fixtures.ts";

const form = (page: Page) => page.locator("#e2e-form");

const FIXTURE = {
  metadata: {
    $Version: "4.01",
    $EntityContainer: "Test.Container",
    $Reference: {
      "https://oasis-tcs.github.io/odata-vocabularies/vocabularies/Org.OData.Core.V1.json": { $Include: [{ $Namespace: "Org.OData.Core.V1", $Alias: "Core" }] },
      "https://aster.dev/vocabularies/Aster.Data.V1.json": { $Include: [{ $Namespace: "Aster.Data.V1", $Alias: "AsterData" }] },
    },
    Test: {
      FormRecord: {
        $Kind: "EntityType",
        $Key: ["id"],
        "@Core.Description": "Record",
        "@AsterData.PluralTitle": "Records",
        "@AsterData.TitleField": "name",
        id: { $Type: "Edm.Int32", "@Core.Computed": true },
        name: { "@Core.Description": "Name", "@AsterData.MinLength": 1 },
        status: {
          "@Core.Description": "Status",
          "@Validation.AllowedValues": [
            { Value: "active", "@Core.Description": "Active" },
            { Value: "paused", "@Core.Description": "Paused" },
            { Value: "archived", "@Core.Description": "Archived" },
          ],
        },
        installType: {
          $Nullable: true,
          "@Core.Description": "Install type",
          "@Validation.AllowedValues": [
            { Value: "single_server", "@Core.Description": "Single server" },
            { Value: "multi_server", "@Core.Description": "Multiple servers" },
          ],
        },
        due: { $Type: "Edm.Date", $Nullable: true, "@Core.Description": "Due" },
        done: { $Type: "Edm.Boolean", "@Core.Description": "Done" },
        overrides: { $Type: "Edm.Boolean", $Nullable: true, "@Core.Description": "Use overrides" },
        budget: { $Type: "Edm.Decimal", $Precision: 12, $Scale: 2, "@Core.Description": "Budget", "@Validation.Minimum": 0 },
        behindDays: { $Type: "Edm.Int32", $Nullable: true, "@Core.Description": "Days behind", "@Validation.Minimum": 1 },
        clientId: { $Type: "Edm.Int32", $Nullable: true, "@Core.Description": "Client" },
        pin: { $Type: "Edm.Boolean", "@Core.Description": "Pinned" },
        ownerId: { $Type: "Edm.Int32", $Nullable: true, "@Core.Description": "Owner" },
        createdAt: { $Type: "Edm.DateTimeOffset", "@Core.Computed": true, "@Core.Description": "Created" },
      },
      Owner: {
        $Kind: "EntityType",
        $Key: ["id"],
        "@Core.Description": "Owner",
        "@AsterData.TitleField": "name",
        id: { $Type: "Edm.Int32", "@Core.Computed": true },
        name: { "@Core.Description": "Name", "@AsterData.MinLength": 1 },
      },
      Container: {
        $Kind: "EntityContainer",
        FormRecords: { $Collection: true, $Type: "Test.FormRecord" },
        Owners: { $Collection: true, $Type: "Test.Owner" },
      },
    },
  },
  data: {
    FormRecords: [
      { id: 1, name: "Spring launch", status: "active", due: "2026-10-09", done: false, budget: "12000.00", behindDays: null, clientId: 1, pin: true, ownerId: 1, createdAt: "2026-01-05T09:00:00Z" },
      { id: 2, name: "Brand refresh", status: "paused", due: null, done: true, budget: "4000.00", behindDays: 3, clientId: 2, pin: false, ownerId: 2, createdAt: "2026-02-05T09:00:00Z" },
      { id: 3, name: "Billing v2", status: "active", due: "2026-11-10", done: false, budget: "9000.00", behindDays: null, clientId: null, pin: false, ownerId: 1, createdAt: "2026-03-05T09:00:00Z" },
    ],
    Owners: [{ id: 1, name: "Ada" }, { id: 2, name: "Ken" }],
  },
};

/** A page that loads the library once and a small service with every field type. */
async function dataPage(page: Page): Promise<void> {
  await page.goto(pageUrl("/playground/composition.html"));
  await page.evaluate(async (fixture) => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const mock = await mockLib.createMockService({ ...fixture, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    (globalThis as any).e2eCtx = await lib.DataContext.connect(mock.transport);
  }, FIXTURE);
}

test("masked text entry keeps values out of Field and Form feedback", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] });
    await records.ensure(0, 3);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const element = document.createElement("aster-form");
    Object.assign(element, { id: "e2e-form", model: edit, chrome: { errorSummary: true },
      sections: [{ items: [{ field: "name", masked: { reveal: true }, autocomplete: "new-password" }] }] });
    const standalone = document.createElement("aster-field");
    Object.assign(standalone, { id: "standalone", label: "Access token", masked: true });
    document.body.replaceChildren(element, standalone);
    (globalThis as any).e2e = { edit, records, lib };
  });

  const field = form(page).locator("aster-field");
  const input = field.locator("input");
  const standalone = page.locator("#standalone input");
  const toggle = field.getByRole("button", { name: "Show value" });
  await expect(input).toHaveAttribute("type", "password");
  await expect(input).toHaveAttribute("autocomplete", "new-password");
  await expect(input).not.toHaveAttribute("data-op-ignore", "");
  await expect(standalone).toHaveAttribute("type", "password");
  await expect(standalone).toHaveAttribute("autocomplete", "off");
  await expect(page.locator("#standalone button")).toHaveCount(0);
  await standalone.fill("sample-token");
  await expect(page.locator("#standalone")).toHaveJSProperty("value", "sample-token");
  await expect(standalone).not.toHaveAttribute("value", /./);

  await input.fill("example-new-secret");
  await input.evaluate((node: HTMLInputElement) => node.setSelectionRange(2, 5));
  await input.press("Tab");
  await expect(toggle).toBeFocused();
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(input).toHaveAttribute("type", "text");
  expect(await input.evaluate((node: HTMLInputElement) => [node.selectionStart, node.selectionEnd])).toEqual([2, 5]);
  await input.focus();
  await toggle.evaluate(button => {
    const control = button.closest("aster-field")!.querySelector("input")!;
    // A browser that doesn't focus buttons on click can blur the input without a related target.
    if (button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }))) control.blur();
    (button as HTMLButtonElement).click();
  });
  await expect(input).toHaveAttribute("type", "password");
  await expect(input).toBeFocused();
  await toggle.focus();
  await toggle.press("Space");
  await expect(input).toHaveAttribute("type", "text");
  await standalone.focus();
  await expect(input).toHaveAttribute("type", "password");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");

  const change = await page.evaluate(() => {
    const { edit } = (globalThis as any).e2e;
    edit.showErrors({ name: ["The value example-new-secret is invalid"] });
    return edit.values.value.name;
  });
  expect(change).toBe("example-new-secret");
  await expect(field.locator(".aster-error")).toHaveText("This value is not valid");
  await expect(form(page).locator(".aster-form-summary")).toContainText("Name: This value is not valid");
  await expect(form(page)).not.toContainText(/example-new-secret|Spring launch/);
  const revert = field.getByRole("button", { name: "Revert to the saved value" });
  await expect(revert).toHaveAttribute("title", "Revert to the saved value");
  await revert.click();
  await expect(input).toHaveValue("Spring launch");

  await input.fill("");
  await page.evaluate(() => {
    const { edit } = (globalThis as any).e2e;
    edit.validate();
  });
  await expect(field.locator(".aster-error")).toHaveText("This field is required");
  await expect(form(page).locator(".aster-form-summary")).toContainText("Name: This field is required");
  await page.evaluate(() => {
    const { edit } = (globalThis as any).e2e;
    edit.showErrors({ name: ["A previous value of Spring launch was rejected"] });
  });
  await expect(form(page)).not.toContainText("Spring launch");

  await page.locator("#standalone").evaluate(element => {
    Object.assign(element, { multiline: true, rows: 4, keyboard: "numeric" });
  });
  await expect(standalone).toHaveAttribute("type", "password");
  await expect(standalone).not.toHaveAttribute("inputmode", "numeric");
  await page.locator("#standalone").evaluate(element => {
    Object.assign(element, { model: (globalThis as any).e2e.edit, field: "budget" });
  });
  await expect(standalone).toHaveAttribute("type", "password");
  await expect(standalone).not.toHaveAttribute("inputmode", "decimal");

  await toggle.focus();
  await toggle.press("Space");
  await expect(input).toHaveAttribute("type", "text");
  await page.evaluate(() => {
    const { edit, lib, records } = (globalThis as any).e2e;
    const element = document.querySelector("#e2e-form") as any;
    element.model = new lib.EditModel(edit.ctx, "FormRecords", records.keys.value[1]);
  });
  await expect(input).toHaveAttribute("type", "password");
  await expect(input).toHaveValue("Brand refresh");
  await toggle.focus();
  await toggle.press("Space");
  await expect(input).toHaveAttribute("type", "text");
  const detachedType = await form(page).evaluate(node => {
    node.remove();
    const type = node.querySelector("input")?.type;
    document.body.prepend(node);
    return type;
  });
  expect(detachedType).toBe("password");
  await page.evaluate(() => {
    const element = document.querySelector("#e2e-form") as any;
    element.policy = { readOnly: true };
    element.sections = [{ items: [{ field: "name", masked: true, presentation: { display: () => "Raw value alias" } }] }];
  });
  await expect(input).toHaveValue("••••••••");
  await expect(toggle).toHaveCount(0);
});

test("composition validates masked text and autocomplete configuration", async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  expect(await page.evaluate(async () => {
    const { asterComponents } = await import("/lib/aster-ui.js" as string);
    const { masked, autocomplete } = asterComponents.Field.props;
    const formItem = (item: object) => asterComponents.Form.props.sections.validate([{ items: [item] }]);
    return [
      masked.validate({ reveal: true }),
      masked.validate({ reveal: "yes" }),
      autocomplete.validate("section-signin current-password"),
      autocomplete.validate("   "),
      formItem({ field: "name", masked: true, autocomplete: "off" }),
      formItem({ field: "name", masked: true, control: "multiline" }),
      formItem({ field: "name", autocomplete: "off", control: "radio" }),
    ];
  })).toEqual([true, false, true, false, true, false, false]);
});

test("session defaults yield to model rules while Form restrictions only narrow the host", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    edit.applyPolicy({ readOnly: true, disabled: true, fields: { behindDays: { required: true } } });
    const scope = new lib.PageScope();
    const on = lib.signal(true);
    scope.publish("page", lib.valuesPublication({ on }));
    edit.applyRules(scope, "form", {
      name: { readOnly: { when: { op: "eq", field: "page.on", value: false }, reason: "A page rule unlocked this." } },
      budget: { enabled: { when: { op: "eq", field: "page.on", value: true } } },
    });
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{ title: "Basics", items: ["name", "budget", "behindDays"] }];
    document.body.append(element);
    (globalThis as unknown as { e2e: unknown }).e2e = { edit, on };
  });

  const name = form(page).locator('[data-field="name"] input');
  const budget = form(page).locator('[data-field="budget"] input');
  const behind = form(page).locator('[data-field="behindDays"] input');
  // Session defaults yield to model rules; host restrictions still narrow those results.
  await expect(name).not.toHaveAttribute("readonly", "");
  await expect(budget).not.toBeDisabled();
  await expect(budget).toHaveAttribute("readonly", "");
  await expect(behind).toHaveAttribute("aria-required", "true");
  await expect(form(page).locator('[data-field="behindDays"] .aster-optional')).toHaveCount(0);

  await page.evaluate(() => { (document.querySelector("#e2e-form") as any).policy = { readOnly: true, disabled: true }; });
  await expect(name).toHaveAttribute("readonly", "");
  await expect(budget).toBeDisabled();
  await page.evaluate(() => { (document.querySelector("#e2e-form") as any).policy = {}; (globalThis as any).e2e.on.value = false; });
  await expect(name).toHaveAttribute("readonly", "");
  await expect(budget).toBeDisabled();
  await expect(form(page).locator('[data-field="name"] .aster-hint')).toContainText("A page rule unlocked this.");
});

test("a section without a title is a plain grid, and a text field takes a trailing action", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const button = document.createElement("button");
    button.textContent = "Invite";
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.saveOnEnter = true;
    element.sections = [{ columns: 1, items: [{ field: "name", title: "Invite by name", trailing: button }, "budget"] }];
    (globalThis as any).e2eSubmits = 0;
    element.addEventListener("form-submit", (e: Event) => { e.preventDefault(); (globalThis as any).e2eSubmits++; });
    document.body.append(element);
  });
  await expect(form(page).locator("aster-section")).toHaveCount(0);
  await expect(form(page).locator(".aster-form-grid")).toHaveCount(1);
  await expect(form(page).getByRole("textbox", { name: "Invite by name" })).toBeVisible();
  await expect(form(page).locator('[data-field="name"] .aster-field-row').getByRole("button", { name: "Invite" })).toBeVisible();
  await form(page).getByRole("textbox", { name: "Invite by name" }).press("Enter");
  expect(await page.evaluate(() => (globalThis as any).e2eSubmits)).toBe(1);
  // A blank title draws no heading or disclosure button either.
  await page.evaluate(() => { (document.querySelector("#e2e-form") as any).sections = [{ title: " ", items: ["name"] }]; });
  await expect(form(page).locator(".aster-form-grid")).toHaveCount(1);
  await expect(form(page).locator("aster-section")).toHaveCount(0);
  // A titled section still collapses.
  await page.evaluate(() => { (document.querySelector("#e2e-form") as any).sections = [{ title: "Basics", items: ["name"] }]; });
  await expect(form(page).locator("aster-section")).toHaveCount(1);
});

test("read-only timestamp fields use the shared date and time format by default", async ({ page }) => {
  await dataPage(page);
  const formatted = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const form = document.createElement("aster-form");
    Object.assign(form, { id: "e2e-form", model: edit, sections: [{ title: "Details", items: ["createdAt"] }] });
    document.body.append(form);
    return lib.absoluteTime("2026-01-05T09:00:00Z");
  });
  const timestamp = form(page).getByRole("textbox", { name: "Created" });
  await expect(timestamp).toHaveAttribute("readonly", "");
  await expect(timestamp).toHaveValue(formatted);
});

test("a field takes a label, hint, placeholder and typed or custom editor override", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    const people = ctx.collection({ set: "Owners", orderBy: [{ field: "name" }] }, { pageSize: 20 });
    await Promise.all([records.ensure(0, 5), people.ensure(0, 20)]);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{
      title: "Basics",
      items: [
        { field: "name", title: "Project label", hint: "Shown on reports", placeholder: "Brand refresh" },
        { field: "status", control: "text" },
        { field: "ownerId", control: "text", options: people },
        {
          field: "pin",
          control: (c: { value: unknown; write: (value: unknown) => void }) => lib.html`<button type="button" class="e2e-custom"
            @click=${() => c.write(!c.value)}>${c.value ? "Pinned" : "Unpinned"}</button>`,
        },
      ],
    }];
    document.body.append(element);
    (globalThis as unknown as { e2e: unknown }).e2e = { edit };
  });

  const name = form(page).locator('[data-field="name"]');
  await expect(name.locator(".aster-field-label")).toHaveText("Project label");
  await expect(name.locator(".aster-hint")).toHaveText("Shown on reports");
  await expect(name.locator("input")).toHaveAttribute("placeholder", "Brand refresh");
  await expect(name.locator("input")).toHaveAttribute("aria-describedby", /-hint/);

  await expect(form(page).locator('[data-field="status"]')).toHaveJSProperty("tagName", "ASTER-FIELD");
  await expect(form(page).locator('[data-field="status"] input')).toHaveValue("Active");
  await expect(form(page).locator('[data-field="ownerId"]')).toHaveJSProperty("tagName", "ASTER-FIELD");
  await expect(form(page).locator('[data-field="ownerId"] aster-picker')).toHaveCount(0);

  const custom = form(page).locator('[data-field="pin"] .e2e-custom');
  await expect(custom).toHaveText("Pinned");
  await custom.click();
  await expect(custom).toHaveText("Unpinned");
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { values: { value: { pin: boolean } } } } }).e2e.edit.values.value.pin)).toBe(false);
});

test("validation timing, inline errors, the summary and first-invalid focus", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.chrome = { errorSummary: true, autoFocus: true };
    element.validateOn = "exit";
    element.sections = [{ title: "Task", items: ["name", "due"] }];
    document.body.append(element);
    (globalThis as unknown as { e2e: { form: unknown; edit: unknown } }).e2e = { form: element, edit };
  });

  const nameField = form(page).locator('[data-field="name"] input');
  const summary = form(page).locator(".aster-form-summary");
  await nameField.fill("");
  await nameField.press("Tab");
  await expect(form(page).locator('[data-field="name"] .aster-error')).toContainText("Name can't be blank.");
  await expect(summary).toContainText("There is 1 problem");
  await expect(summary).toContainText("can't be blank");
  // exit validation asked for the first invalid field; it takes focus back.
  await expect(nameField).toBeFocused();

  // Inline errors off leaves the summary as the only visible error surface.
  await nameField.fill("Release notes");
  await nameField.press("Tab");
  await expect(summary).toHaveCount(0);
  await page.evaluate(() => ((globalThis as unknown as { e2e: { form: { showInlineErrors: boolean } } }).e2e.form.showInlineErrors = false));
  await nameField.fill("");
  await nameField.press("Tab");
  await expect(summary).toContainText("There is 1 problem");
  await expect(form(page).locator(".aster-error")).toHaveCount(0);
  await summary.getByRole("button").click();
  await expect(nameField).toBeFocused();

  // Change validation shows and clears the error while the field stays focused.
  await page.evaluate(() => {
    const { form } = (globalThis as unknown as { e2e: { form: { showInlineErrors: boolean; validateOn: string } } }).e2e;
    form.showInlineErrors = true;
    form.validateOn = "change";
  });
  await nameField.fill("");
  await expect(form(page).locator('[data-field="name"] .aster-error')).toContainText("Name can't be blank.");
  await nameField.fill("Release notes");
  await expect(form(page).locator('[data-field="name"] .aster-error')).toHaveCount(0);

  // Submit validation waits for the host's validate().
  await page.evaluate(() => {
    const { form } = (globalThis as unknown as { e2e: { form: { validateOn: string; edit: { validate(): boolean } } } }).e2e;
    form.validateOn = "submit";
  });
  await nameField.fill("");
  await nameField.press("Tab");
  await expect(form(page).locator('[data-field="name"] .aster-error')).toHaveCount(0);
  await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { validate(): boolean } } }).e2e.edit.validate());
  await expect(form(page).locator('[data-field="name"] .aster-error')).toContainText("Name can't be blank.");
});

test("date bounds, formats, placeholder, dismissal and out-of-range validation", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{ title: "Due", items: ["due"] }];
    document.body.append(element);
    (globalThis as unknown as { e2e: { edit: unknown } }).e2e = { edit };
  });
  const date = form(page).locator("aster-date");
  const input = date.locator("input");
  await page.evaluate(() => {
    const element = document.querySelector("#e2e-form aster-date") as unknown as Record<string, unknown>;
    element.min = "2026-10-05";
    element.max = "2026-10-20";
    element.format = "iso";
    element.placeholder = "Pick a date";
  });
  await expect(input).toHaveValue("2026-10-09");
  await expect(input).toHaveAttribute("placeholder", "Pick a date");
  await page.evaluate(() => ((document.querySelector("#e2e-form aster-date") as unknown as Record<string, unknown>).format = "short"));
  await expect(input).toHaveValue("9 Oct 26");
  await page.evaluate(() => ((document.querySelector("#e2e-form aster-date") as unknown as Record<string, unknown>).format = "medium"));
  await expect(input).toHaveValue("9 Oct 2026");

  await date.locator(".aster-date-button").click();
  const calendar = date.locator("[role=dialog]");
  await expect(calendar).toBeVisible();
  const tooLate = calendar.locator('[id$="-2026-10-21"]');
  await expect(tooLate).toHaveAttribute("aria-disabled", "true");
  await tooLate.click({ force: true });
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { values: { value: { due: string } } } } }).e2e.edit.values.value.due)).toBe("2026-10-09");
  await calendar.locator('[id$="-2026-10-12"]').click();
  await expect(calendar).toHaveCount(0);
  await expect(input).toHaveValue("12 Oct 2026");

  await page.evaluate(() => ((document.querySelector("#e2e-form aster-date") as unknown as Record<string, unknown>).dismissOnSelect = false));
  await date.locator(".aster-date-button").click();
  await calendar.locator('[id$="-2026-10-13"]').click();
  await expect(calendar).toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { values: { value: { due: string } } } } }).e2e.edit.values.value.due)).toBe("2026-10-13");
  await page.keyboard.press("Escape");
  await expect(calendar).toHaveCount(0);

  await input.fill("2026-10-25");
  await input.press("Tab");
  await expect(form(page).locator(".aster-error")).toContainText("Choose 20 Oct 2026 or earlier.");
  await input.fill("2026-10-01");
  await input.press("Tab");
  await expect(form(page).locator(".aster-error")).toContainText("Choose 5 Oct 2026 or later.");
});

test("switch labels reword the state, and read-only and disabled stop the toggle", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const element = document.createElement("aster-switch") as HTMLElement & Record<string, any>;
    element.id = "e2e-switch";
    element.binding = { ctx, set: "FormRecords", key: records.keys.value[0], field: "pin" };
    element.onLabel = "Visible";
    element.offLabel = "Hidden";
    document.body.append(element);
    (globalThis as unknown as { e2e: { element: unknown } }).e2e = { element };
  });
  const element = page.locator("#e2e-switch");
  const toggle = element.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(element.locator(".aster-switch-state")).toHaveText("Visible");
  await expect(toggle).toHaveAccessibleDescription("Visible");

  await page.evaluate(() => ((globalThis as unknown as { e2e: { element: Record<string, unknown> } }).e2e.element.readOnly = true));
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await toggle.dispatchEvent("click");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(toggle).toHaveAttribute("aria-readonly", "true");

  await page.evaluate(() => {
    const { element } = (globalThis as unknown as { e2e: { element: Record<string, unknown> } }).e2e;
    element.readOnly = false;
    element.disabled = true;
  });
  await expect(toggle).toBeDisabled();
  await toggle.dispatchEvent("click");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
});

test("choice filters, clears and explains an empty result; a bound select clears a nullable field", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const choice = document.createElement("aster-choice") as HTMLElement & Record<string, any>;
    choice.id = "e2e-choice";
    choice.label = "Period";
    choice.options = [
      { value: "week", label: "This week" },
      { value: "month", label: "This month" },
      { value: "quarter", label: "This quarter" },
    ];
    choice.value = "week";
    choice.filter = true;
    choice.clearable = true;
    choice.noResults = "Nothing here";
    choice.addEventListener("change", (event) => ((globalThis as unknown as { e2eChange: unknown }).e2eChange = (event as CustomEvent).detail));
    document.body.append(choice);
  });
  const choice = page.locator("#e2e-choice");
  const combo = choice.getByRole("combobox", { name: "Period" });
  const clear = choice.locator(".aster-select-clear");
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(combo).toHaveText("Choose…");
  expect(await page.evaluate(() => (globalThis as unknown as { e2eChange: unknown }).e2eChange)).toBeNull();

  await page.evaluate(() => {
    const element = document.querySelector("#e2e-choice") as unknown as { value: unknown };
    element.value = "week";
  });
  await combo.click();
  await page.keyboard.type("zzz");
  await expect(choice.locator(".aster-choice-empty")).toHaveText("Nothing here");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Escape");
  await combo.click();
  await page.keyboard.type("mon");
  await expect(choice.getByRole("option")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(combo).toHaveText("This month");
  expect(await page.evaluate(() => (globalThis as unknown as { e2eChange: unknown }).e2eChange)).toBe("month");

  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    edit.set("clientId", 1);
    const select = document.createElement("aster-select") as HTMLElement & Record<string, any>;
    select.id = "e2e-select";
    select.model = edit;
    select.field = "clientId";
    select.labelled = true;
    select.choices = [{ value: 1, label: "Acme" }, { value: 2, label: "Beta" }];
    select.placeholder = "Pick a client";
    select.clearable = true;
    select.filter = true;
    select.noResults = "No client matches";
    document.body.append(select);
    (globalThis as unknown as { e2e: { edit: unknown } }).e2e = { edit };
  });
  const select = page.locator("#e2e-select");
  const selected = select.getByRole("combobox");
  await expect(selected).toHaveText("Acme");
  await select.locator(".aster-select-clear").click();
  await expect(selected).toHaveText("Pick a client");
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { values: { value: { clientId: unknown } } } } }).e2e.edit.values.value.clientId)).toBeNull();
  await selected.click();
  await page.keyboard.type("zzz");
  await expect(select.locator(".aster-choice-empty")).toHaveText("No client matches");
});

test("Form checkboxes have optional labels only for nullable flags and can label inline", async ({ page }) => {
  await dataPage(page);
  const positions = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const edit = new lib.EditModel(ctx, "FormRecords", undefined, { done: null, overrides: null, pin: false });
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{ items: ["done", "overrides", { field: "pin", labelPosition: "end" }] }];
    document.body.append(element);
    const validates = (item: object) => lib.asterComponents.Form.props.sections.validate([{ items: [item] }]);
    return [
      validates({ field: "pin", control: "check", labelPosition: "end" }),
      validates({ field: "name", control: "text", labelPosition: "end" }),
      validates({ field: "pin", labelPosition: "beside" }),
    ];
  });
  const done = form(page).locator('[data-field="done"]');
  const overrides = form(page).locator('[data-field="overrides"]');
  const pin = form(page).locator('[data-field="pin"]');
  await expect(done.getByText("Optional", { exact: true })).toHaveCount(0);
  await expect(overrides.getByText("Optional", { exact: true })).toBeVisible();
  await expect(overrides.getByRole("checkbox")).toHaveJSProperty("indeterminate", true);
  await pin.locator("label.aster-check").getByText("Pinned").click();
  await expect(pin.getByRole("checkbox", { name: "Pinned" })).toBeChecked();
  expect(positions).toEqual([true, false, false]);
});

test("a Form select shows its null prompt and keeps None as the selected clear option", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const edit = new lib.EditModel(ctx, "FormRecords", undefined, { installType: null });
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{ items: [{ field: "installType", placeholder: "Choose one" }, "status"] }];

    const select = document.createElement("aster-select") as HTMLElement & Record<string, any>;
    select.id = "e2e-install-select";
    select.model = edit;
    select.field = "installType";
    select.clearable = true;
    document.body.append(element, select);
    (globalThis as any).e2e = { edit };
  });

  const combo = form(page).getByRole("combobox", { name: "Install type" });
  const standalone = page.locator("#e2e-install-select");
  const standaloneCombo = standalone.getByRole("combobox");
  await expect(combo).toHaveText("Choose one");
  await expect(combo).toHaveAttribute("data-placeholder", "");
  await expect(form(page).getByRole("combobox", { name: "Status" })).toHaveText("Choose…");
  await expect(standaloneCombo).toHaveText("None");

  await combo.press("ArrowDown");
  const none = form(page).getByRole("option", { name: "None" });
  await expect(none).toHaveAttribute("aria-selected", "true");
  await expect(none).toHaveAttribute("data-active", "");
  await combo.press("ArrowDown");
  await combo.press("Enter");
  await expect(combo).toHaveText("Single server");
  await expect(combo).not.toHaveAttribute("data-placeholder");
  await combo.press("ArrowDown");
  await none.click();
  await expect(combo).toHaveText("Choose one");
  expect(await page.evaluate(() => (globalThis as any).e2e.edit.values.value.installType)).toBeNull();

  await form(page).evaluate(el => Object.assign(el, { policy: { readOnly: true } }));
  await expect(combo).toHaveAttribute("aria-readonly", "true");
  await expect(combo).toHaveText("None");
  await expect(combo).not.toHaveAttribute("data-placeholder");
  await form(page).evaluate(el => Object.assign(el, { policy: { disabled: true } }));
  await expect(combo).toHaveAttribute("aria-disabled", "true");
  await expect(combo).toHaveText("None");
  await expect(combo).not.toHaveAttribute("data-placeholder");
  await form(page).evaluate(el => Object.assign(el, { policy: {} }));
  await expect(combo).toHaveText("Choose one");

  await standalone.evaluate(el => Object.assign(el, { placeholder: "Choose…" }));
  await expect(standaloneCombo).toHaveText("Choose…");
  await standaloneCombo.press("ArrowDown");
  await standalone.getByRole("option", { name: "Single server" }).click();
  await standalone.getByRole("button", { name: /^Clear/ }).click();
  await expect(standaloneCombo).toHaveText("Choose…");
  expect(await page.evaluate(() => (globalThis as any).e2e.edit.values.value.installType)).toBeNull();

  await standalone.evaluate(el => Object.assign(el, { choices: [{ value: null, label: "No preference" }] }));
  await expect(standaloneCombo).toHaveText("No preference");
});

test("button tone, size and native disabled", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const danger = document.createElement("aster-button") as HTMLElement & Record<string, any>;
    danger.id = "e2e-danger";
    danger.label = "Delete";
    danger.tone = "danger";
    danger.size = "sm";
    const off = document.createElement("aster-button") as HTMLElement & Record<string, any>;
    off.id = "e2e-off";
    off.label = "Save";
    off.disabled = true;
    off.reason = "Nothing to save";
    document.body.append(danger, off);
    (globalThis as unknown as { e2e: { clicks: number } }).e2e = { clicks: 0 };
    off.addEventListener("click", () => ((globalThis as unknown as { e2e: { clicks: number } }).e2e.clicks++));
  });
  const danger = page.locator("#e2e-danger button");
  await expect(danger).toHaveAttribute("data-tone", "danger");
  await expect(danger).toHaveAttribute("data-size", "sm");
  const style = await page.evaluate(() => {
    const button = document.querySelector("#e2e-danger button")!;
    const probe = document.createElement("span");
    probe.style.color = "var(--aster-negative)";
    document.body.append(probe);
    const negative = getComputedStyle(probe).color;
    probe.remove();
    const tight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--aster-ctl-tight"));
    return { colour: getComputedStyle(button).color, negative, height: parseFloat(getComputedStyle(button).height), tight };
  });
  expect(style.colour).toBe(style.negative);
  expect(style.height).toBe(style.tight);

  const off = page.locator("#e2e-off button");
  await expect(off).toBeDisabled();
  await off.click({ force: true });
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { clicks: number } }).e2e.clicks)).toBe(0);
});

test("an icon-only button is square, centres its icon and is named by its label", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const zoom = Object.assign(document.createElement("aster-button"), { id: "e2e-zoom", label: "Zoom in", labelled: false, busyLabel: "Zooming",
      icon: lib.html`<svg id="e2e-zoom-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>` });
    const plain = Object.assign(document.createElement("aster-button"), { id: "e2e-plain", label: "Plain", labelled: false });
    document.body.append(zoom, plain);
  });
  const zoom = page.getByRole("button", { name: "Zoom in" });
  await expect(zoom).toHaveAttribute("title", "Zoom in");
  await expect(page.locator("#e2e-zoom .aster-label-swap")).toHaveCount(0);
  const geometry = await page.evaluate(() => {
    const button = document.querySelector("#e2e-zoom button")!.getBoundingClientRect();
    const icon = document.querySelector("#e2e-zoom-icon")!.getBoundingClientRect();
    return { width: button.width, height: button.height, left: icon.left - button.left, right: button.right - icon.right };
  });
  expect(geometry.width).toBe(geometry.height);
  expect(geometry.left).toBeCloseTo(geometry.right, 1);

  await page.evaluate(() => { (document.querySelector("#e2e-zoom") as HTMLElement & { busy: boolean }).busy = true; });
  await expect(page.getByRole("button", { name: "Zooming" })).toHaveAttribute("title", "Zooming");
  await page.evaluate(() => { Object.assign(document.querySelector("#e2e-zoom")!, { busy: false, reason: "Already at full zoom" }); });
  await expect(zoom).toHaveAccessibleDescription("Already at full zoom");

  // Without an icon there is nothing else to show, so the label stays.
  await expect(page.locator("#e2e-plain .aster-label-swap")).toHaveText("Plain");
  await expect(page.locator("#e2e-plain button")).not.toHaveAttribute("aria-label", /./);
});

test("columns, label orientation and Enter-to-save with a cancelable form-submit", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const records = ctx.collection({ set: "FormRecords", orderBy: [{ field: "id" }] }, { pageSize: 5 });
    await records.ensure(0, 5);
    const edit = new lib.EditModel(ctx, "FormRecords", records.keys.value[0]);
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.columns = 3;
    element.titleOrientation = "start";
    element.saveOnEnter = true;
    element.sections = [
      { title: "First", items: ["name", "status"] },
      { title: "Second", columns: 1, items: ["budget"] },
    ];
    document.body.append(element);
    (globalThis as unknown as { e2e: { edit: unknown; allow: boolean; events: number } }).e2e = { edit, allow: false, events: 0 };
    element.addEventListener("form-submit", (event) => {
      const state = (globalThis as unknown as { e2e: { allow: boolean; events: number } }).e2e;
      state.events++;
      if (!state.allow) event.preventDefault();
    });
  });

  const grids = form(page).locator(".aster-form-grid");
  expect(await grids.nth(0).evaluate((element) => (element as HTMLElement).style.getPropertyValue("--columns"))).toBe("3");
  expect(await grids.nth(1).evaluate((element) => (element as HTMLElement).style.getPropertyValue("--columns"))).toBe("1");
  await expect(form(page)).toHaveAttribute("data-title-orientation", "start");
  await page.evaluate(() => document.querySelector("#e2e-form")!.setAttribute("style", "--aster-form-label-width: 12rem"));
  const field = form(page).locator('[data-field="name"]');
  expect(await field.evaluate((element) => getComputedStyle(element).gridTemplateColumns.split(" ")[0])).toBe("192px");
  const label = await field.locator(".aster-field-label").boundingBox();
  const input = await field.locator("input").boundingBox();
  expect(label!.x + label!.width).toBeLessThan(input!.x + 1);
  expect(Math.abs(label!.y - input!.y)).toBeLessThan(20);

  const name = field.locator("input");
  await name.fill("Renamed by Enter");
  await name.press("Enter");
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { events: number } }).e2e.events)).toBe(1);
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { edit: { dirty: { value: boolean } } } }).e2e.edit.dirty.value)).toBe(true);
  await page.evaluate(() => ((globalThis as unknown as { e2e: { allow: boolean } }).e2e.allow = true));
  await name.press("Enter");
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { e2e: { edit: { dirty: { value: boolean } } } }).e2e.edit.dirty.value)).toBe(false);
  expect(await page.evaluate(() => (globalThis as unknown as { e2e: { events: number } }).e2e.events)).toBe(2);
  expect(await page.evaluate(() => {
    const w = globalThis as any;
    return w.e2eCtx.store.record("FormRecords", w.e2e.edit.key.value)?.value?.entity.name;
  })).toBe("Renamed by Enter");
});

test("the composition validator accepts the data forms and rejects functions and bad values", async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const authoring = lib.defineCompositeRegistry({
      models: { empty: lib.defineCompositeModel({ inputs: {}, exports: {}, create: () => ({ values: {} }) }) },
      components: lib.asterComponents,
    });
    const diagnostics = (type: string, props: object) => authoring.diagnostics({
      version: 1, name: "form-test", model: { type: "empty" }, children: { control: { type, props } }, layout: { child: "control" },
    });
    return {
      valid: [
        diagnostics("Form", {
          policy: { readOnly: true, disabled: false },
          chrome: { columns: 3, titleOrientation: "start", showInlineErrors: false, errorSummary: true, autoFocus: true },
          features: [{ kind: "validation", on: "exit" }, { kind: "save" }],
          columns: 3, titleOrientation: "start", showInlineErrors: false, errorSummary: true, autoFocus: true,
          readOnly: true, disabled: false, validateOn: "change", saveOnEnter: true,
          sections: [{ title: "Basics", items: [{ field: "name", title: "Name", hint: "Help", placeholder: "A name", readOnly: true, disabled: false, control: "select" }] }],
        }),
        diagnostics("DateField", { min: "2026-01-01", max: "2026-12-31", format: "iso", placeholder: "Pick a date", dismissOnSelect: false }),
        diagnostics("Switch", { disabled: true, readOnly: false, onLabel: "On", offLabel: "Off" }),
        diagnostics("Choice", { filter: true, clearable: true, noResults: "No matches", disabled: false }),
        diagnostics("Select", { filter: true, clearable: true, noResults: "No matches", placeholder: "Pick one" }),
        diagnostics("Button", { tone: "danger", size: "sm", disabled: true }),
      ],
      invalid: [
        diagnostics("Form", { sections: [{ title: "Bad", items: [{ field: "name", required: true }] }] }),
        diagnostics("Form", { sections: [{ title: "Bad", items: [{ field: "name", control: () => null }] }] }),
        diagnostics("Form", { sections: [{ title: "Bad", items: [{ field: "name", control: "canvas" }] }] }),
        diagnostics("Form", { validateOn: "blur" }),
        diagnostics("Form", { chrome: { columns: 0 } }),
        diagnostics("Form", { features: [{ kind: "save" }, { kind: "save" }] }),
        diagnostics("DateField", { format: "long" }),
        diagnostics("DateField", { min: "soon" }),
        diagnostics("Switch", { disabled: "yes" }),
        diagnostics("Choice", { filter: "yes" }),
        diagnostics("Button", { tone: "ghost" }),
      ],
    };
  });
  for (const diagnostics of result.valid) expect(diagnostics).toEqual([]);
  for (const diagnostics of result.invalid) expect(diagnostics).toHaveLength(1);
});

test("errors on fields the form doesn't show are still reported when saving is blocked", async ({ page }) => {
  await dataPage(page);
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const edit = new lib.EditModel(ctx, "FormRecords", undefined, { name: "Spring launch", done: false, budget: "10.00", pin: false });
    const element = document.createElement("aster-form") as HTMLElement & Record<string, any>;
    element.id = "e2e-form";
    element.model = edit;
    element.sections = [{ title: "Basics", items: ["name"] }];
    document.body.append(element);
    (globalThis as any).e2e = { edit };
    await edit.save();
  });
  // Absent from the layout: the local check blocks the save and says why, with no field to focus.
  const summary = form(page).locator(".aster-form-summary");
  await expect(summary).toContainText("Status is required.");
  await expect(summary.getByRole("button")).toHaveCount(0);

  // Hidden by a form rule: the local check skips it, so the server's refusal is what reports it.
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    const edit = new lib.EditModel(ctx, "FormRecords", undefined, { name: "Spring launch", done: false, budget: "10.00", pin: false });
    const scope = new lib.PageScope();
    scope.publish("page", lib.valuesPublication({ on: lib.signal(true) }));
    edit.applyRules(scope, "form", { status: { visible: { when: { op: "eq", field: "page.on", value: false } } } });
    const element = document.querySelector("#e2e-form") as HTMLElement & Record<string, any>;
    element.model = edit;
    element.sections = [{ title: "Basics", items: ["name", "status"] }];
    (globalThis as any).e2e = { edit, saved: await edit.save() };
  });
  expect(await page.evaluate(() => (globalThis as any).e2e.saved ?? null)).toBeNull();
  await expect(form(page).locator('[data-field="status"]')).toHaveCount(0);
  await expect(summary).toContainText(/status/i);
});

test("a titled dialog focuses its form's first field once the form has rendered", async ({ page }) => {
  await dataPage(page);
  const open = (move: "none" | "footer" | "close" | "listener" | "hidden" | "hidden-autofocus" | "fieldset" | "heading") => page.evaluate(async (move) => {
    const lib = await import("/lib/aster-ui.js" as string);
    const ctx = (globalThis as any).e2eCtx;
    document.querySelector("#e2e-dialog")?.remove();
    const edit = new lib.EditModel(ctx, "FormRecords");
    const dialog = document.createElement("aster-dialog") as HTMLElement & Record<string, any>;
    dialog.id = "e2e-dialog";
    dialog.title = "New record";
    dialog.showCloseButton = true;
    dialog.footer = lib.html`<button type="button" id="e2e-cancel">Cancel</button><button type="button" id="e2e-save">Save</button>`;
    document.body.append(dialog);
    await new Promise(requestAnimationFrame);
    // As an application does: the content arrives with the request to open.
    const form = lib.html`<aster-form .model=${edit} .sections=${[{ items: ["name", "budget"] }]}></aster-form>`;
    dialog.content = move === "hidden" ? lib.html`<input id="e2e-hidden" style="display:none">${form}`
      : move === "hidden-autofocus" ? lib.html`<input id="e2e-hidden" style="display:none" autofocus>${form}`
      : move === "fieldset" ? lib.html`<fieldset disabled><input id="e2e-locked" autofocus></fieldset>${form}`
      : move === "heading" ? lib.html`<h3 id="e2e-heading" tabindex="-1" autofocus>Details</h3>${form}` : form;
    if (move === "listener") dialog.addEventListener("open", () => document.querySelector<HTMLElement>("#e2e-save")!.focus());
    dialog.show();
    if (move === "footer") document.querySelector<HTMLElement>("#e2e-save")!.focus();
    if (move === "close") dialog.close();
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    const active = document.activeElement as HTMLElement | null;
    return active?.closest("[data-field]")?.getAttribute("data-field") ?? active?.id ?? active?.tagName ?? null;
  }, move);

  expect(await open("none")).toBe("name");
  // Focus the person moved, and a dialog already closed, are left alone.
  expect(await open("footer")).toBe("e2e-save");
  expect(await open("close")).not.toBe("name");
  // Focus an open listener placed stands; an element that isn't rendered is never the target.
  expect(await open("listener")).toBe("e2e-save");
  expect(await open("hidden")).toBe("name");
  expect(await open("hidden-autofocus")).toBe("name");
  expect(await open("fieldset")).toBe("name");
  // A visible autofocus target is honoured even when only programmatically focusable.
  expect(await open("heading")).toBe("e2e-heading");
});

import { expect, test } from "@playwright/test";
import type { Field, Form, PickerOptions } from "@getaster/elements";

test("string suggestions preserve free text and choose only the active option", async ({ page }) => {
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    await import("/lib/aster-ui.js" as string);
    const field = document.createElement("aster-field") as Field;
    field.label = "Version";
    field.suggestions = ["1.17.0", "1.16.1", "", "1.17.0", "2.0.0"];
    field.addEventListener("input", () => { field.dataset.inputs = String(Number(field.dataset.inputs ?? 0) + 1); });
    document.body.prepend(field);
  });
  const input = page.getByRole("combobox", { name: "Version", exact: true });
  const field = input.locator("xpath=ancestor::aster-field");
  const list = page.getByRole("listbox", { name: "Version" });
  await page.getByRole("button", { name: "Show suggestions" }).click();
  await expect(list.getByRole("option")).toHaveText(["1.17.0", "1.16.1", "2.0.0"]);
  await expect(input).toHaveAttribute("aria-autocomplete", "list");
  await expect(input).toHaveAttribute("aria-expanded", "true");
  await expect(input).toHaveAttribute("aria-controls", (await list.getAttribute("id"))!);
  await expect(input).not.toHaveAttribute("aria-activedescendant");
  await input.fill("1.1");
  await expect(list.getByRole("option")).toHaveText(["1.17.0", "1.16.1"]);
  await input.press("ArrowDown");
  await expect(input).toHaveValue("1.1");
  await expect(input).toHaveAttribute("aria-activedescendant", (await list.getByRole("option").first().getAttribute("id"))!);
  const inputs = Number(await field.getAttribute("data-inputs"));
  await input.press("Enter");
  await expect(input).toHaveValue("1.17.0");
  await expect(field).toHaveAttribute("data-inputs", String(inputs + 1));
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(field).toHaveAttribute("data-inputs", String(inputs + 1));
  await input.fill("2.");
  await list.getByRole("option", { name: "2.0.0", exact: true }).click();
  await expect(input).toHaveValue("2.0.0");
  await input.fill("1.");
  await expect(list.getByRole("option")).toHaveText(["1.17.0", "1.16.1"]);
  await expect(input).not.toHaveAttribute("aria-activedescendant");
  await input.press("Enter");
  await expect(list).toBeHidden();
  await expect(input).toHaveAttribute("aria-expanded", "false");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("1.");
  await input.press("1");
  await expect(list.getByRole("option")).toHaveText(["1.17.0", "1.16.1"]);
  await input.fill("private build");
  await expect(list).toContainText("No suggestions.");
  await input.press("Escape");
  await expect(input).toHaveValue("private build");
  await input.fill("another build");
  await input.press("Tab");
  await expect(list).toBeHidden();
  await expect(input).toHaveValue("another build");
  expect(await field.evaluate((element: Field) => element.value)).toBe("another build");
});

test("a modal Form suggests records from its configured list and keeps ordinary validation", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 720 });
  await page.goto("/playground/composition.html");
  await page.evaluate(async () => {
    const ui = await import("/lib/aster-ui.js" as string);
    const { createMockService } = await import("/lib/aster-ui-mock.js" as string);
    const metadata = { $Version: "4.01", $EntityContainer: "Test.Container", Test: {
      Choice: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, listId: {}, label: {},
        position: { $Type: "Edm.Int32" } },
      Request: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, os: { $MaxLength: 30 } },
      Container: { $Kind: "EntityContainer", Choices: { $Collection: true, $Type: "Test.Choice" },
        Requests: { $Collection: true, $Type: "Test.Request" } },
    } };
    const mock = await createMockService({ metadata, wasm: new URL("/lib/odata_mock.wasm", location.href), data: {
      Requests: [],
      Choices: [
        { id: 1, listId: "os", label: "Debian", position: 2 },
        { id: 2, listId: "os", label: "Alpine", position: 1 },
        { id: 3, listId: "os", label: "Ubuntu", position: 3 },
        { id: 4, listId: "version", label: "Ubuntu Legacy", position: 1 },
      ],
    } });
    const dialog = document.createElement("dialog");
    const ctx = await ui.DataContext.connect(async (request: import("@getaster/data").ODataRequest) => {
      const url = decodeURIComponent(request.url);
      if (url.includes("debian")) {
        dialog.dataset.slowSearch = "started";
        await new Promise(resolve => setTimeout(resolve, 450));
      }
      if (url.includes("custom unix")) {
        const response = await mock.transport(request);
        dialog.dataset.customSearch = "started";
        await new Promise<void>(resolve => dialog.addEventListener("release-suggestions", () => resolve(), { once: true }));
        dialog.dataset.customSearch = "finished";
        return response;
      }
      return mock.transport(request);
    });
    const suggestions: PickerOptions = new ui.PickerOptions(ctx, {
      set: "Choices", display: "label", filter: { op: "eq", field: "listId", value: "os" },
      orderBy: [{ field: "position" }], pageSize: 2,
    });
    const model = new ui.EditModel(ctx, "Requests");
    const authoring = ui.defineCompositeRegistry({
      models: { request: ui.defineCompositeModel({
        inputs: {}, exports: { model: ui.compositeTypes.instance(ui.EditModel), suggestions: ui.compositeTypes.instance(ui.PickerOptions) },
        create: () => ({ values: { model, suggestions } }),
      }) },
      components: { Form: ui.asterComponents.Form },
    });
    const composition = authoring.validate({ version: 1, name: "Request", model: { type: "request" },
      children: { form: { type: "Form", props: { model: { ref: "model.model" },
        features: [{ kind: "save" }, { kind: "validation", on: "change" }],
        sections: [{ items: [{ field: "os", title: "Operating system", suggestions: { ref: "model.suggestions" } }] }] } } },
      layout: { child: "form" },
    });
    document.body.append(dialog);
    dialog.showModal();
    new ui.Composite(composition, authoring.registry).mount(dialog);
    dialog.addEventListener("form-submit", event => {
      event.preventDefault();
      const form = event.target as Form;
      form.dataset.submitted = String(Number(form.dataset.submitted ?? 0) + 1);
    });
  });
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: "Operating system" });
  await dialog.getByRole("button", { name: "Show suggestions" }).click();
  const list = dialog.getByRole("listbox");
  await expect(list.getByRole("option").first()).toHaveText("Alpine");
  await input.fill("debian");
  await expect(dialog).toHaveAttribute("data-slow-search", "started");
  await input.fill("ubuntu");
  await expect(list.getByRole("option")).toHaveText(["Ubuntu"]);
  await input.fill("");
  await expect(list.getByRole("option").first()).toHaveText("Alpine");
  await input.fill("ubuntu");
  await expect(list.getByRole("option")).toHaveText(["Ubuntu"]);
  await input.press("ArrowDown");
  await input.press("Enter");
  await expect(input).toHaveValue("Ubuntu");
  const form = dialog.locator("aster-form");
  await expect(form).not.toHaveAttribute("data-submitted");
  expect(await form.evaluate((element: Form) => element.model?.values.value.os)).toBe("Ubuntu");
  await input.fill("custom operating system beyond maximum length");
  await expect(input).toHaveAttribute("aria-invalid", "true");
  await input.fill("Custom Unix");
  await expect(input).not.toHaveAttribute("aria-invalid");
  await expect(dialog).toHaveAttribute("data-custom-search", "started");
  await expect(list).toBeVisible();
  await expect(input).not.toHaveAttribute("aria-activedescendant");
  await input.press("Enter");
  await expect(form).toHaveAttribute("data-submitted", "1");
  await expect(input).toHaveValue("Custom Unix");
  await expect(list).toBeHidden();
  await dialog.dispatchEvent("release-suggestions");
  await expect(dialog).toHaveAttribute("data-custom-search", "finished");
  await expect(list).toBeHidden();
  await input.press("Backspace");
  await expect(list).toBeVisible();
  await input.fill("ubuntu");
  await expect(list.getByRole("option")).toHaveText(["Ubuntu"]);
  await form.evaluate((element: Form) => { element.disabled = true; });
  await expect(list).toBeHidden();
  await expect(dialog.getByRole("textbox", { name: "Operating system" })).toBeDisabled();
});

// The radio group: a member's role bound through a form, in the control-states showcase.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const group = (page: Page, name: string) => page.locator("#radio-groups").getByRole("radiogroup", { name, exact: true });
const ready = async (page: Page, query = "") => {
  await page.goto(`/playground/control-states.html${query}`);
  await expect(page.locator("#radio-groups")).toHaveAttribute("data-ready", "true");
};
/** The bound value of the nth form in the section. */
const value = (page: Page, form: number, field: string) => page.evaluate(([form, field]) => {
  const el = document.querySelectorAll("#radio-group-forms aster-form")[form as number] as unknown as { model: { values: { value: Record<string, unknown> } } };
  return el.model.values.value[field as string];
}, [form, field] as const);

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} radio groups at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await ready(page, `?theme=${theme}&scheme=${scheme}`);
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await expect(page.locator("#radio-groups")).toHaveScreenshot(`radio-groups-${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).include("#radio-groups").analyze();
      expect(accessibility.violations).toEqual([]);
    });
  }
}

test("options carry their descriptions and the field's own help", async ({ page }) => {
  await ready(page);
  const role = group(page, "Role");
  await expect(role.getByRole("radio")).toHaveCount(4);
  await expect(role.getByRole("radio", { exact: true, name: "Editor" })).toBeChecked();
  // The label names the option and the description describes it; neither repeats the other.
  const editor = role.getByRole("radio").nth(1);
  await expect(editor).toHaveAccessibleName("Editor");
  await expect(editor).toHaveAccessibleDescription("Changes records and runs reports.");
  await expect(group(page, "Email digest").getByRole("radio").first()).toHaveAccessibleName("None");
  await expect(group(page, "Email digest").getByRole("radio").first()).toHaveAccessibleDescription("");
  await expect(role.getByRole("radio", { exact: true, name: "Owner" })).toBeDisabled();
  await expect(group(page, "Email digest")).toHaveAccessibleDescription("None turns the digest off.");
  // One name per group: the inputs share it, so the platform treats them as one choice.
  expect(await role.getByRole("radio").evaluateAll(els => new Set(els.map(el => (el as HTMLInputElement).name)).size)).toBe(1);
});

test("arrow keys move and choose, skip a disabled option, and write to the model", async ({ page }) => {
  await ready(page);
  const role = group(page, "Role");
  await page.locator("#radio-group-heading").click();
  await role.getByRole("radio", { exact: true, name: "Viewer" }).focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  // Tab reaches the checked option, not the first.
  await expect(role.getByRole("radio", { exact: true, name: "Editor" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(role.getByRole("radio", { exact: true, name: "Administrator" })).toBeChecked();
  expect(await value(page, 0, "role")).toBe("admin");
  // Owner is disabled, so the next stop wraps to Viewer.
  await page.keyboard.press("ArrowDown");
  await expect(role.getByRole("radio", { exact: true, name: "Viewer" })).toBeChecked();
  await expect(role.getByRole("radio", { exact: true, name: "Viewer" })).toBeFocused();
  expect(await value(page, 0, "role")).toBe("viewer");
  // Back up past the start, skipping Owner again.
  await page.keyboard.press("ArrowUp");
  await expect(role.getByRole("radio", { exact: true, name: "Administrator" })).toBeChecked();
  expect(await value(page, 0, "role")).toBe("admin");
  // A change is marked and can be reverted from the label.
  await page.locator("#radio-groups").getByRole("button", { name: "Revert Role to Editor" }).click();
  await expect(role.getByRole("radio", { exact: true, name: "Editor" })).toBeChecked();
  expect(await value(page, 0, "role")).toBe("editor");
});

test("a nullable field offers None, and None writes null rather than text", async ({ page }) => {
  await ready(page);
  const digest = group(page, "Email digest");
  await expect(digest.getByRole("radio", { exact: true, name: "None" })).toBeChecked();
  await digest.getByText("Weekly").click();
  expect(await value(page, 0, "digest")).toBe("weekly");
  await digest.getByText("None").click();
  expect(await value(page, 0, "digest")).toBeNull();
});

test("read-only stays focusable and refuses clicks and keys; disabled leaves the tab order", async ({ page }) => {
  await ready(page);
  const readOnly = group(page, "Read-only role");
  await expect(readOnly).toHaveAttribute("aria-readonly", "true");
  await expect(readOnly).toHaveAccessibleDescription("Read-only in this form.");
  const viewer = readOnly.getByRole("radio", { exact: true, name: "Viewer" });
  await viewer.focus();
  await expect(viewer).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(viewer).toBeChecked();
  await expect(viewer).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(viewer).toBeChecked();
  await readOnly.getByText("Administrator").click();
  await expect(viewer).toBeChecked();
  await expect(readOnly.getByRole("radio", { exact: true, name: "Administrator" })).not.toBeChecked();
  expect(await value(page, 2, "role")).toBe("viewer");

  const disabled = group(page, "Disabled role");
  for (const radio of await disabled.getByRole("radio").all()) await expect(radio).toBeDisabled();
  await expect(disabled.getByRole("radio", { exact: true, name: "Viewer" })).toBeChecked();
  await expect(disabled).toHaveAccessibleDescription("Disabled in this form.");
});

test("a required role left unchosen is invalid until one is chosen", async ({ page }) => {
  await ready(page);
  const role = group(page, "Role, not chosen");
  await expect(role).toHaveAttribute("aria-invalid", "true");
  await expect(role).toHaveAttribute("aria-required", "true");
  await expect(role).toHaveAccessibleDescription("Role is required.");
  for (const radio of await role.getByRole("radio").all()) await expect(radio).not.toBeChecked();
  await role.getByText("Editor").click();
  await page.evaluate(() => (document.querySelectorAll("#radio-group-forms aster-form")[4] as unknown as { model: { validateField(n: string): void } }).model.validateField("role"));
  await expect(role).not.toHaveAttribute("aria-invalid", "true");
  expect(await value(page, 4, "role")).toBe("editor");
});

test("a value that is none of the options still shows, checked and disabled", async ({ page }) => {
  await ready(page);
  await page.evaluate(() => (document.querySelectorAll("#radio-group-forms aster-form")[2] as unknown as { model: { set(n: string, v: unknown): void } }).model.set("role", "guest"));
  const extra = group(page, "Read-only role").getByRole("radio").last();
  await expect(extra).toHaveAccessibleName("guest");
  await expect(extra).toBeChecked();
  await expect(extra).toBeDisabled();
  await expect(extra).toHaveAccessibleDescription("Not one of the choices");
});

test("cards show the checked option and every state in forced colours", async ({ page }) => {
  await ready(page);
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  const cards = group(page, "Role as cards");
  const card = (name: string) => cards.locator(".aster-radio").filter({ hasText: name });
  const look = (name: string) => card(name).evaluate(el => { const s = getComputedStyle(el); return { border: s.borderTopColor, outline: s.outlineStyle, width: s.borderTopWidth }; });
  const checked = await look("Administrator");
  const plain = await look("Viewer");
  expect(checked.border).not.toBe(plain.border);
  expect(checked.outline).toBe("solid");
  expect(plain.outline).toBe("none");
  // Checking a card doesn't move the others.
  expect(checked.width).toBe(plain.width);
  // A disabled option's description is greyed with its label, not left at full strength.
  const owner = await card("Owner").evaluate(el => [el.querySelector(".aster-radio-label")!, el.querySelector(".aster-radio-description")!].map(n => getComputedStyle(n).color));
  const viewer = await card("Viewer").evaluate(el => getComputedStyle(el.querySelector(".aster-radio-description")!).color);
  expect(owner[1]).toBe(owner[0]);
  expect(owner[1]).not.toBe(viewer);
});

test("the form refuses radio settings without the radio control, and YAML checks them", async ({ page }) => {
  await page.goto("/playground/composition.html");
  const result = await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui.js" as string);
    const authoring = lib.defineCompositeRegistry({ models: { empty: lib.defineCompositeModel({ inputs: {}, exports: {}, create: () => ({ values: {} }) }) }, components: lib.asterComponents });
    const diagnostics = (type: string, props: object) => authoring.diagnostics({ version: 1, name: "radio", model: { type: "empty" }, children: { control: { type, props } }, layout: { child: "control" } });
    const form = (item: object) => diagnostics("Form", { sections: [{ items: [item] }] });
    return {
      valid: [
        form({ field: "role", control: "radio", radio: { choiceDetails: { owner: { description: "Hands over ownership.", disabled: true } }, appearance: "cards" } }),
        form({ field: "count", control: "radio", radio: { choices: [{ value: 1, label: "One" }, { value: null, label: "Unset" }] } }),
        diagnostics("RadioGroup", { appearance: "cards", choiceDetails: { viewer: { description: "Reads." } } }),
      ],
      invalid: [
        form({ field: "role", control: "select", radio: { appearance: "cards" } }),
        form({ field: "role", radio: { appearance: "cards" } }),
        form({ field: "role", control: "radio", radio: { choices: [], choiceDetails: {} } }),
        form({ field: "role", control: "radio", radio: { appearance: "tiles" } }),
        diagnostics("RadioGroup", { appearance: "grid" }),
        diagnostics("RadioGroup", { choices: [{ value: "a" }] }),
        diagnostics("RadioGroup", { choiceDetails: { a: { disabled: "yes" } } }),
      ],
    };
  });
  for (const d of result.valid) expect(d).toEqual([]);
  for (const d of result.invalid) expect(d).toHaveLength(1);
});

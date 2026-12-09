import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} controls at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/playground/control-states.html?theme=${theme}&scheme=${scheme}`);
      const controls = page.locator("#controls");
      await expect(controls).toHaveAttribute("data-ready", "true");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.locator("#checks").getByRole("checkbox", { name: "Checked", exact: true })).toBeChecked();
      await expect(page.locator("#checks").getByRole("checkbox", { name: "Mixed", exact: true })).toHaveJSProperty("indeterminate", true);
      await expect(page.getByRole("textbox", { name: "Invalid quantity", exact: true })).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("textbox", { name: "Read-only project", exact: true })).toHaveAttribute("readonly", "");
      const treeExample = page.getByRole("region", { name: "Task hierarchy controls" });
      await expect(treeExample.getByRole("combobox", { name: "Parent task in this project" })).toBeVisible();
      await expect(treeExample.locator("label.aster-check").getByRole("checkbox", { name: "Done" })).toBeVisible();
      await expect(treeExample.getByRole("treegrid", { name: "Tasks in this project" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const region = page.getByRole("combobox", { name: "Region", exact: true });
      await expect(region).toHaveCSS("min-height", "30px");
      await region.selectOption({ label: "Americas" });
      await expect(region).toHaveValue("Americas");
      await expect(page.getByRole("combobox", { name: "Unavailable region", exact: true })).toBeDisabled();
      await page.locator("#focus-check").focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(page.locator("#focus-check")).toBeFocused();
      await expect(page.locator("#focus-check")).toHaveCSS("outline-style", "solid");
      await expect(controls).toHaveScreenshot(`${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).analyze();
      expect(accessibility.violations).toEqual([]);
      await page.emulateMedia({ forcedColors: "active" });
      await page.keyboard.press("Space");
      await expect(page.locator("#focus-check")).toBeChecked();
      await expect(page.locator("#focus-check")).toHaveCSS("outline-style", "solid");
      const accessToken = page.getByLabel("Example access token", { exact: true });
      const reveal = page.locator("aster-field").filter({ has: accessToken }).getByRole("button", { name: "Show value" });
      await expect(accessToken).toHaveAttribute("type", "password");
      await expect(page.getByLabel("Read-only access token")).toHaveValue("••••••••");
      await expect(page.getByLabel("Disabled access token")).toBeDisabled();
      await accessToken.focus();
      await accessToken.press("Tab");
      await expect(reveal).toBeFocused();
      await expect(reveal).toHaveCSS("outline-style", "solid");
      await reveal.press("Space");
      await expect(reveal).toHaveAttribute("aria-pressed", "true");
      await expect(accessToken).toHaveAttribute("type", "text");
      await page.locator("#focus-check").focus();
      await expect(accessToken).toHaveAttribute("type", "password");
      // Shadows are dropped in forced colours; the shared button keeps a real edge.
      await expect(page.getByRole("button", { name: "Save", exact: true })).toHaveCSS("border-top-width", "1px");
    });
  }
}

test("swapped button labels stay centered at the reserved width", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#controls")).toHaveAttribute("data-ready", "true");
  await page.locator("#buttons").evaluate(container => {
    container.append(Object.assign(document.createElement("aster-button"), {
      id: "swap-label", label: "Next", busyLabel: "Checking…", confirmLabel: "Done", tone: "primary",
    }));
  });
  await page.evaluate(() => document.fonts.ready);
  const host = page.locator("#swap-label");
  const button = host.locator("button");
  const measure = () => button.evaluate(element => {
    const label = element.querySelector(".aster-label-swap > :not([data-off])")!;
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    const bounds = element.getBoundingClientRect();
    return { width: bounds.width, offset: text.x + text.width / 2 - (bounds.x + bounds.width / 2) };
  });
  await expect(button).toHaveAccessibleName("Next");
  const idle = await measure();
  expect(Math.abs(idle.offset)).toBeLessThan(1);
  await host.evaluate(element => { Object.assign(element, { dir: "rtl", busy: true }); });
  await expect(button).toHaveAccessibleName("Checking…");
  expect(await measure()).toEqual({ width: expect.closeTo(idle.width, 0), offset: expect.closeTo(0, 0) });
  await host.evaluate((element: import("@getaster/elements").Button) => {
    element.busy = false;
    element.confirm(10_000);
  });
  await expect(button).toHaveAccessibleName("Done");
  expect(await measure()).toEqual({ width: expect.closeTo(idle.width, 0), offset: expect.closeTo(0, 0) });
});

test("repeated buttons keep visible text and use specific accessible names", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  const examples = page.locator("#named-buttons");
  const alex = examples.getByRole("button", { name: "Manage Alex Morgan", exact: true });
  const sam = examples.getByRole("button", { name: "Manage Sam Rivera", exact: true });
  await expect(alex).toHaveText("Manage");
  await expect(sam).toHaveText("Manage");
  await alex.click();
  await expect(examples.getByRole("status")).toHaveText("Managing Alex Morgan");

  const host = examples.getByRole("listitem").filter({ hasText: "Alex Morgan" }).locator("aster-button");
  const native = host.locator("button");
  await host.evaluate(el => { Object.assign(el, { busyLabel: "Managing…", busy: true }); });
  await expect(native).toHaveAccessibleName("Managing…");
  await host.evaluate(el => {
    const button = el as HTMLElement & { confirm(ms: number): void };
    Object.assign(button, { busy: false, confirmLabel: "Managed" });
    button.confirm(10_000);
  });
  await expect(native).toHaveAccessibleName("Managed");
  const samHost = examples.getByRole("listitem").filter({ hasText: "Sam Rivera" }).locator("aster-button");
  await expect(samHost.locator("button")).toHaveAccessibleName("Manage Sam Rivera");
  const invalidLabel = await samHost.evaluate(el => {
    try {
      Object.assign(el, { accessibleLabel: 12 });
    } catch (error) {
      if (error instanceof TypeError) return error.message;
      throw error;
    }
  });
  expect(invalidLabel).toBe("accessibleLabel must be text");
  await expect(samHost.locator("button")).toHaveAccessibleName("Manage Sam Rivera");
  await samHost.evaluate(el => { Object.assign(el, { accessibleLabel: "  " }); });
  await expect(samHost.locator("button")).toHaveAccessibleName("Manage");
});

test("a check's label can sit beside the box, on one line", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#controls")).toHaveAttribute("data-ready", "true");
  const checks = page.locator("#checks");
  const after = checks.locator("aster-check").nth(3), before = checks.locator("aster-check").nth(4);
  const afterBox = after.getByRole("checkbox", { name: "Label after", exact: true });
  const beforeBox = before.getByRole("checkbox", { name: "Label before", exact: true });
  await expect(after.locator(".aster-field-head")).toHaveCount(0);
  // Text and box share a line, in the order asked for.
  const line = async (check: typeof after) => check.evaluate(el => {
    const box = el.querySelector("input")!.getBoundingClientRect(), text = el.querySelector(".aster-check-label")!.getBoundingClientRect();
    return { textFirst: text.right <= box.left, sameLine: Math.abs((text.top + text.bottom) / 2 - (box.top + box.bottom) / 2) < 3 };
  });
  expect(await line(after)).toEqual({ textFirst: false, sameLine: true });
  expect(await line(before)).toEqual({ textFirst: true, sameLine: true });
  // Clicking the text toggles the box.
  await expect(afterBox).toBeChecked();
  await after.getByText("Label after", { exact: true }).click();
  await expect(afterBox).not.toBeChecked();
  // On a stored record the change is pending, with Revert on the same line.
  await after.evaluate(async (el: any) => {
    const url = "/lib/aster-ui.js", mockUrl = "/lib/aster-ui-mock.js";
    const { DataContext, EditModel, keyText } = await import(url); const { createMockService } = await import(mockUrl);
    const json = async (name: string) => (await fetch(`/lib/demo/${name}.json`)).json();
    const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await DataContext.connect(mock.transport);
    const task = (await json("data")).Tasks.find((t: any) => t.done === true);
    await ctx.reload("Tasks", keyText([task.id]));
    el.model = new EditModel(ctx, "Tasks", keyText([task.id]));
  });
  await expect(afterBox).toBeChecked();
  await after.getByText("Label after", { exact: true }).click();
  await expect(after).toHaveAttribute("data-pending", "");
  const revert = after.getByRole("button", { name: /^Revert Label after/ });
  await expect(revert).toBeVisible();
  expect(Math.abs((await revert.boundingBox())!.y + (await revert.boundingBox())!.height / 2 - ((await afterBox.boundingBox())!.y + (await afterBox.boundingBox())!.height / 2))).toBeLessThan(4);
  await revert.click();
  await expect(afterBox).toBeChecked();
  await beforeBox.focus(); await page.keyboard.press("Space");
  await expect(beforeBox).toBeChecked();
  // Right to left: "end" follows the text direction.
  await after.evaluate(el => el.setAttribute("dir", "rtl"));
  expect(await line(after)).toEqual({ textFirst: true, sameLine: true });
  await after.evaluate(el => el.removeAttribute("dir"));
  // Unlabelled, the position doesn't show a label; above restores the head.
  await after.evaluate((el: any) => { el.labelled = false; });
  await expect(after.locator(".aster-check-label")).toHaveCount(0);
  await expect(afterBox).toHaveAccessibleName("Label after");
  await after.evaluate((el: any) => { el.labelled = true; el.labelPosition = "above"; });
  await expect(after.locator(".aster-field-head")).toHaveCount(1);
  await expect(after.locator(".aster-check-label")).toHaveCount(0);
  const error = await after.evaluate((el: any) => { try { el.labelPosition = "below"; return "accepted"; } catch (e) { return (e as Error).name; } });
  expect(error).toBe("TypeError");
});

test("a field's label can sit before the control, keeping its Revert and its hint below", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#controls")).toHaveAttribute("data-ready", "true");
  await page.evaluate(async () => {
    const url = "/lib/aster-ui.js", mockUrl = "/lib/aster-ui-mock.js";
    const { DataContext, EditModel, keyText } = await import(url); const { createMockService } = await import(mockUrl);
    const json = async (name: string) => (await fetch(`/lib/demo/${name}.json`)).json();
    const mock = await createMockService({ metadata: await json("metadata"), data: await json("data"), wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await DataContext.connect(mock.transport);
    await ctx.reload("Tasks", keyText([1]));
    const field = Object.assign(document.createElement("aster-field"), {
      id: "e2e-beside", model: new EditModel(ctx, "Tasks", keyText([1])), field: "title",
      label: "Task", labelled: true, labelPosition: "start", hint: "Shown on the board",
    });
    field.style.width = "420px";
    document.querySelector("main")!.prepend(field);
  });
  const field = page.locator("#e2e-beside");
  const input = page.getByRole("textbox", { name: "Task", exact: true });
  await expect(field).toHaveAttribute("data-label-position", "start");
  const geometry = async () => field.evaluate(el => {
    const r = (s: string) => el.querySelector(s)!.getBoundingClientRect();
    const label = r(".aster-field-label"), control = r(".aster-field"), hint = r(".aster-hint");
    return { labelFirst: label.right < control.left, centred: Math.abs((label.top + label.bottom) / 2 - (control.top + control.bottom) / 2) < 3,
      hintBelow: hint.top >= control.bottom && Math.abs(hint.left - control.left) < 1 };
  });
  expect(await geometry()).toEqual({ labelFirst: true, centred: true, hintBelow: true });

  // A change shows Revert in the label's column, before the control.
  await input.fill("Launch email, third draft");
  const revert = field.getByRole("button", { name: /^Revert Task/ });
  await expect(revert).toBeVisible();
  expect((await revert.boundingBox())!.x + (await revert.boundingBox())!.width).toBeLessThan((await input.boundingBox())!.x);
  await revert.click();
  await expect(input).toHaveValue("Launch email, second draft");

  // Right to left: the label follows the text direction.
  await field.evaluate(el => el.setAttribute("dir", "rtl"));
  expect(await field.evaluate(el => el.querySelector(".aster-field-label")!.getBoundingClientRect().left > el.querySelector("input")!.getBoundingClientRect().right)).toBe(true);
  await field.evaluate(el => el.removeAttribute("dir"));

  // Unlabelled, nothing is placed; only a check takes "end".
  await field.evaluate((el: any) => { el.labelled = false; });
  await expect(field).not.toHaveAttribute("data-label-position", /./);
  await expect(input).toHaveAccessibleName("Task");
  const error = await field.evaluate((el: any) => { try { el.labelPosition = "end"; return "accepted"; } catch (e) { return (e as Error).name; } });
  expect(error).toBe("TypeError");
});

for (const theme of ["lamplight", "harbour"]) for (const scheme of ["light", "dark"]) {
  for (const width of [1000, 375]) {
    test(`${theme} ${scheme} meters and sliders at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(`/playground/control-states.html?theme=${theme}&scheme=${scheme}`);
      const measures = page.locator("#measures");
      await expect(measures).toHaveAttribute("data-ready", "true");
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByRole("meter", { name: "Over budget" })).toHaveAttribute("aria-valuetext", "£12,400.00 of £10,000.00, Poor");
      await expect(page.getByRole("slider", { name: "Invalid" })).toHaveAttribute("aria-invalid", "true");
      await expect(page.getByRole("slider", { name: "Read-only" })).toHaveAttribute("aria-readonly", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      // The screenshot holds the keyboard-focused state.
      await page.getByRole("slider", { name: "Volume" }).focus();
      await page.keyboard.press("ArrowRight");
      await expect(page.getByRole("slider", { name: "Volume" })).toHaveCSS("outline-style", "solid");
      await expect(measures).toHaveScreenshot(`measures-${theme}-${scheme}-${width}.png`, { animations: "disabled", caret: "hide", maxDiffPixels: 20 });
      const accessibility = await new AxeBuilder({ page }).analyze();
      expect(accessibility.violations).toEqual([]);
      await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
      await expect(page.locator(".aster-meter-track").first()).toHaveCSS("border-top-width", "1px");
      await expect(page.locator(".aster-slider-rail").first()).toHaveCSS("border-top-width", "1px");
    });
  }
}

test("a slider thumb shows hover and drag states", async ({ page }) => {
  await page.goto("/playground/control-states.html");
  await expect(page.locator("#measures")).toHaveAttribute("data-ready", "true");
  const thumb = page.getByRole("slider", { name: "Volume" });
  await thumb.scrollIntoViewIfNeeded();
  const rest = await thumb.evaluate((el) => getComputedStyle(el).borderTopColor);
  await thumb.hover();
  await expect.poll(() => thumb.evaluate((el) => getComputedStyle(el).borderTopColor)).not.toBe(rest);
  await page.mouse.down();
  await expect(thumb).toHaveAttribute("data-active", "");
  await expect(thumb).toHaveCSS("cursor", "grabbing");
  await page.mouse.up();
  await expect(thumb).not.toHaveAttribute("data-active", "");
});

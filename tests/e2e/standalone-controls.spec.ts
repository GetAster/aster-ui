// Field, check and switch without a model hold page state themselves; a
// button with `pressed` is a toggle button.
import { expect, test, pageUrl } from "./cdp.ts";

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl("/playground/composition.html"));
  await page.evaluate(async () => {
    await import("/lib/aster-ui.js" as string);
    const host = document.createElement("div");
    host.id = "e2e-standalone";
    const log: string[] = [];
    (globalThis as unknown as { e2eLog: string[] }).e2eLog = log;
    const make = <T extends HTMLElement>(tag: string, props: Record<string, unknown>): T => {
      const element = document.createElement(tag) as T;
      Object.assign(element, props);
      for (const type of ["input", "change", "click"]) element.addEventListener(type, () => log.push(`${tag}:${type}`));
      host.append(element);
      return element;
    };
    make("aster-field", { id: "e2e-search", label: "Search messages", value: "inv" });
    make("aster-check", { id: "e2e-check", label: "Online only", labelled: true, labelPosition: "end" });
    make("aster-switch", { id: "e2e-switch", label: "Background refresh", checked: true });
    make("aster-button", { id: "e2e-toggle", label: "Bold", pressed: false });
    document.body.append(host);
  });
});

const log = (page: import("@playwright/test").Page) => page.evaluate(() => (globalThis as unknown as { e2eLog: string[] }).e2eLog.splice(0));
const prop = (page: import("@playwright/test").Page, id: string, name: string) =>
  page.evaluate(([id, name]) => (document.getElementById(id!) as unknown as Record<string, unknown>)[name!], [id, name]);

test("an unbound field keeps its value as typed and fires the native events", async ({ page }) => {
  const input = page.getByRole("textbox", { name: "Search messages" });
  await expect(input).toHaveValue("inv");
  await expect(input).not.toHaveAttribute("aria-required", "true");
  await input.fill("invoice");
  expect(await prop(page, "e2e-search", "value")).toBe("invoice");
  await input.press("Tab");
  expect(await log(page)).toEqual(expect.arrayContaining(["aster-field:input", "aster-field:change"]));
  await page.evaluate(() => ((document.getElementById("e2e-search") as unknown as { value: string }).value = ""));
  await expect(input).toHaveValue("");
});

test("an unbound check holds checked, toggles by click and Space, and fires change", async ({ page }) => {
  const box = page.getByRole("checkbox", { name: "Online only" });
  await expect(box).not.toBeChecked();
  expect(await box.evaluate((input: HTMLInputElement) => input.indeterminate)).toBe(false);
  await page.getByText("Online only").click();
  await expect(box).toBeChecked();
  expect(await prop(page, "e2e-check", "checked")).toBe(true);
  await box.press("Space");
  await expect(box).not.toBeChecked();
  expect(await prop(page, "e2e-check", "checked")).toBe(false);
  expect((await log(page)).filter((entry) => entry.endsWith(":change"))).toEqual(["aster-check:change", "aster-check:change"]);

  await page.evaluate(() => ((document.getElementById("e2e-check") as unknown as { hostReadOnly: boolean }).hostReadOnly = true));
  await box.click();
  await expect(box).not.toBeChecked();
});

test("an unbound switch holds checked, toggles from its row, and fires change", async ({ page }) => {
  const toggle = page.getByRole("switch", { name: "Background refresh" });
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.getByText("Background refresh").click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  expect(await prop(page, "e2e-switch", "checked")).toBe(false);
  await toggle.press("Space");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect((await log(page)).filter((entry) => entry === "aster-switch:change")).toHaveLength(2);

  await page.evaluate(() => ((document.getElementById("e2e-switch") as unknown as { readOnly: boolean }).readOnly = true));
  await toggle.dispatchEvent("click");
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect((await log(page)).filter((entry) => entry === "aster-switch:change")).toHaveLength(0);
});

test("a button with pressed is a toggle button and follows a signal", async ({ page }) => {
  const button = page.getByRole("button", { name: "Bold" });
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(async () => {
    const { signal } = await import("/lib/aster-ui.js" as string);
    const on = signal(false);
    const element = document.getElementById("e2e-toggle") as unknown as HTMLElement & { pressed: unknown };
    element.pressed = on;
    element.addEventListener("click", () => (on.value = !on.value));
  });
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => ((document.getElementById("e2e-toggle") as unknown as { pressed: unknown }).pressed = undefined));
  await expect(button).not.toHaveAttribute("aria-pressed");
});

test("rows sets how many lines a multiline field starts at, and it still grows", async ({ page }) => {
  await page.evaluate(() => {
    const field = document.createElement("aster-field") as HTMLElement & Record<string, unknown>;
    Object.assign(field, { id: "e2e-body", label: "Message", rows: 8 });
    document.getElementById("e2e-standalone")!.append(field);
  });
  const body = page.getByRole("textbox", { name: "Message", exact: true });
  const lineHeight = await body.evaluate((el) => parseFloat(getComputedStyle(el).lineHeight));
  const empty = (await body.boundingBox())!.height;
  expect(empty).toBeGreaterThanOrEqual(lineHeight * 8 - 1);
  await body.fill(Array.from({ length: 12 }, (_, i) => `Line ${i + 1}`).join("\n"));
  expect((await body.boundingBox())!.height).toBeGreaterThan(empty);
  const one = page.getByRole("textbox", { name: "Search messages" });
  expect(await one.evaluate((el) => el.localName)).toBe("input");
});

test("a quiet button has no frame until hovered, and can be pressed", async ({ page }) => {
  await page.evaluate(() => Object.assign(document.getElementById("e2e-toggle")!, { tone: "quiet", pressed: false }));
  const button = page.getByRole("button", { name: "Bold" });
  const look = () => button.evaluate((el) => { const s = getComputedStyle(el); return { shadow: s.boxShadow, background: s.backgroundColor }; });
  await expect.poll(async () => (await look()).shadow).toBe("none");
  const rest = await look();
  await button.hover();
  await expect.poll(async () => (await look()).background).not.toBe(rest.background);
  await page.evaluate(() => Object.assign(document.getElementById("e2e-toggle")!, { pressed: true }));
  await expect(button).toHaveAttribute("aria-pressed", "true");
});

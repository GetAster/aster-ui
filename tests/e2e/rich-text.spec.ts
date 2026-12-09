import { expect, test, type Page, type Locator } from "@playwright/test";
import type { EditModel } from "@getaster/data";
import type { Form } from "@getaster/elements";
import type { RichTextField, RichTextSnapshot } from "@getaster/elements-preview/rich-text";

type RangeTestField = RichTextField & { testSnapshot: RichTextSnapshot };

test("rich text ranges target a snapshot of the editor document", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const field = document.createElement("aster-rich-text") as RichTextField;
    field.id = "range-field";
    field.settings = { label: "Range draft" };
    field.formats = ["bold", "heading", "bulletList", "codeBlock", "image"];
    field.attachments = { referenceSchemes: ["attachment"] };
    field.value = '<h2>Check &amp; revise</h2><p>First 🚀 <strong>repeat</strong><br>after</p><p></p>'
      + '<ul><li><p>Second repeat</p><ul><li><p>Nested</p></li></ul></li></ul>'
      + '<p>before<img src="attachment:logo.png" alt="Logo">after</p><pre><code>  x\n y</code></pre>';
    field.addEventListener("value-change", () => { field.dataset.changed = "yes"; });
    document.body.prepend(field);
  });
  const field = page.locator("#range-field");
  const textbox = field.getByRole("textbox", { name: "Range draft" });
  await expect(textbox).toBeVisible();
  const snapshot = await field.evaluate((element: RangeTestField) => {
    element.testSnapshot = element.textSnapshot()!;
    return { text: element.testSnapshot.text, frozen: Object.isFrozen(element.testSnapshot) };
  });
  expect(snapshot).toEqual({
    text: "Check & revise\nFirst 🚀 repeat\nafter\n\nSecond repeat\nNested\nbefore\uFFFCafter\n  x\n y\n",
    frozen: true,
  });
  const chosen = await field.evaluate((element: RangeTestField) => {
    const snapshot = element.testSnapshot;
    const split = snapshot.text.indexOf("🚀") + 1;
    const from = snapshot.text.lastIndexOf("repeat");
    return {
      split: element.selectTextRange(snapshot, { from: split, to: split }),
      foreign: element.selectTextRange({ text: snapshot.text }, { from, to: from + 6 }),
      selected: element.selectTextRange(snapshot, { from, to: from + 6 }),
    };
  });
  expect(chosen).toEqual({ split: false, foreign: false, selected: true });
  await expect(textbox).toBeFocused();
  await expect.poll(() => textbox.evaluate(node => {
    const selection = document.getSelection()!;
    const range = selection.getRangeAt(0);
    return { text: selection.toString(), inItem: node.contains(range.startContainer)
      && range.startContainer.parentElement?.closest("li")?.textContent?.startsWith("Second repeat") === true };
  })).toEqual({ text: "repeat", inItem: true });
  await expect(field).not.toHaveAttribute("data-changed");
  await expect(field.getByRole("button", { name: "Undo" })).toBeDisabled();
  await insertText(page, "changed");
  await expect(textbox).toContainText("Second changed");
  expect(await field.evaluate((element: RangeTestField) =>
    element.selectTextRange(element.testSnapshot, { from: 0, to: 1 }))).toBe(false);
  await field.getByRole("button", { name: "Undo" }).click();
  await expect(textbox).toContainText("Second repeat");
  const boundary = await field.evaluate((element: RangeTestField) => {
    const snapshot = element.textSnapshot()!;
    return {
      undone: element.selectTextRange(element.testSnapshot, { from: 0, to: 1 }),
      boundary: element.selectTextRange(snapshot, { from: 0, to: snapshot.text.indexOf("\n") }),
    };
  });
  expect(boundary).toEqual({ undone: false, boundary: true });
  await expect.poll(() => page.evaluate(() => document.getSelection()?.toString())).toBe("Check & revise");
  expect(await field.evaluate((element: RichTextField) => {
    const snapshot = element.textSnapshot()!;
    const from = snapshot.text.indexOf("\uFFFC") + 1;
    return element.selectTextRange(snapshot, { from, to: from + 5 });
  })).toBe(true);
  await expect.poll(() => page.evaluate(() => document.getSelection()?.toString())).toBe("after");

  const rebuilt = await field.evaluate((element: RangeTestField) => {
    element.testSnapshot = element.textSnapshot()!;
    element.attachments = { referenceSchemes: ["attachment"] };
    return element.selectTextRange(element.testSnapshot, { from: 0, to: 1 });
  });
  expect(rebuilt).toBe(false);
  await expect.poll(() => field.evaluate((element: RangeTestField) => {
    const fresh = element.textSnapshot();
    return Boolean(fresh && fresh !== element.testSnapshot && !element.selectTextRange(element.testSnapshot, { from: 0, to: 1 }));
  })).toBe(true);
});

test("rich text range navigation reveals a caret inside a scrolling modal", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const dialog = document.createElement("dialog");
    dialog.id = "range-dialog";
    dialog.style.cssText = "width: 400px; height: 180px; overflow: auto;";
    const field = document.createElement("aster-rich-text") as RichTextField;
    field.settings = { label: "Modal draft", readOnly: true };
    field.value = Array.from({ length: 60 }, (_, index) => `<p>Paragraph ${index + 1}</p>`).join("");
    const reveal = document.createElement("button");
    reveal.textContent = "Reveal last paragraph";
    reveal.addEventListener("click", () => {
      const snapshot = field.textSnapshot()!;
      const from = snapshot.text.lastIndexOf("Paragraph 60");
      dialog.dataset.revealed = String(field.selectTextRange(snapshot, { from, to: from }));
    });
    dialog.append(reveal, field);
    document.body.append(dialog);
    dialog.showModal();
  });
  const dialog = page.locator("#range-dialog");
  const input = dialog.getByRole("textbox", { name: "Modal draft" });
  await expect(input).toBeVisible();
  await dialog.getByRole("button", { name: "Reveal last paragraph" }).press("Enter");
  await expect(dialog).toHaveAttribute("data-revealed", "true");
  await expect(input).toBeFocused();
  await expect.poll(() => input.evaluate(element => {
    const selection = document.getSelection();
    const last = element.querySelector("p:last-child");
    return selection?.isCollapsed === true && last?.contains(selection.anchorNode) === true;
  })).toBe(true);
  await expect.poll(() => dialog.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  expect(await dialog.locator("aster-rich-text").evaluate((element: RichTextField) => {
    const snapshot = element.textSnapshot()!;
    element.settings = { ...element.settings, disabled: true };
    const disabled = element.selectTextRange(snapshot, { from: 0, to: 0 });
    element.remove();
    return { disabled, detached: element.selectTextRange(snapshot, { from: 0, to: 0 }) };
  })).toEqual({ disabled: false, detached: false });
});


/**
 * Inserts text as typing would, after the editor has drawn its selection.
 * Wordgard handles a key at once but, in Firefox, puts the browser selection
 * in place a frame later; Playwright's insertText reads that selection, and
 * arrives sooner than any person types.
 */
async function insertText(page: Page, text: string): Promise<void> {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.insertText(text);
}

async function pasteHtml(editor: Locator, html: string, text: string): Promise<void> {
  await editor.evaluate((element, { html, text }) => {
    const selection = document.getSelection()!.getRangeAt(0);
    const range = new StaticRange({
      startContainer: selection.startContainer, startOffset: selection.startOffset,
      endContainer: selection.endContainer, endOffset: selection.endOffset,
    });
    const transfer = new DataTransfer();
    transfer.setData("text/plain", text);
    transfer.setData("text/html", html);
    const paste = new InputEvent("beforeinput", {
      bubbles: true, cancelable: true, inputType: "insertFromPaste", dataTransfer: transfer, targetRanges: [range],
    });
    // WebKit drops these constructor arguments, which a real paste carries.
    if (!paste.dataTransfer) Object.defineProperty(paste, "dataTransfer", { value: transfer });
    if (!paste.getTargetRanges().length) Object.defineProperty(paste, "getTargetRanges", { value: () => [range] });
    element.dispatchEvent(paste);
  }, { html, text });
}

test("an uploaded final image leaves a clickable line for the next paragraph", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/playground/rich-text.html");
  const field = page.locator("#attachments aster-rich-text");
  const editor = field.getByRole("textbox");
  await expect(editor).toBeVisible();
  await editor.evaluate(node => {
    const data = new DataTransfer();
    const bytes = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZQAAAAASUVORK5CYII="), char => char.charCodeAt(0));
    data.items.add(new File([bytes], "screen.png", { type: "image/png" }));
    const bounds = node.getBoundingClientRect();
    const drop = new DragEvent("drop", { dataTransfer: data, clientX: bounds.x + 12, clientY: bounds.y + 12, bubbles: true, cancelable: true });
    node.dispatchEvent(drop);
  });
  await expect(editor.getByRole("img", { name: "screen.png" })).toBeVisible();
  const status = field.getByRole("status");
  await expect(status).toContainText("Attachments added.");
  await expect(status).toHaveCSS("font-size", "12px");
  const paragraphs = editor.locator(":scope > p");
  await expect(paragraphs).toHaveCount(2);
  await expect(paragraphs.last()).toHaveText("");
  expect(await field.evaluate((element: import("@getaster/elements-preview/rich-text").RichTextField) => element.value)).not.toMatch(/<p>(?:<br[^>]*>)?<\/p>$/u);
  await field.getByRole("button", { name: "Undo" }).click();
  await expect(editor.locator("img")).toHaveCount(0);
  await expect(paragraphs).toHaveCount(1);
  await field.getByRole("button", { name: "Redo" }).click();
  await expect(paragraphs).toHaveCount(2);
  await paragraphs.last().click();
  await insertText(page, "After the image");
  await expect(paragraphs.last()).toHaveText("After the image");

  const saved = '<ol><li><p><img src="attachment:1" alt="screen.png"></p></li></ol>';
  await field.evaluate((element: import("@getaster/elements-preview/rich-text").RichTextField, value) => {
    element.formats = [...element.formats, "orderedList"];
    element.value = value;
    element.addEventListener("value-change", () => { element.dataset.changedOnLoad = "yes"; }, { once: true });
  }, saved);
  await expect(editor.locator(":scope > ol > li img")).toBeVisible();
  await expect(paragraphs).toHaveCount(1);
  await expect(paragraphs.first()).toHaveText("");
  await expect(field).toHaveJSProperty("value", saved);
  await expect(field).not.toHaveAttribute("data-changed-on-load");
  await expect(field.getByRole("button", { name: "Undo" })).toBeDisabled();
  await paragraphs.first().click();
  await editor.press("Backspace");
  await expect.poll(() => editor.evaluate(element => {
    const selection = document.getSelection();
    const imageBlock = element.querySelector("li p:has(img)");
    return imageBlock?.contains(selection?.anchorNode ?? null) ?? false;
  })).toBe(true);
  await expect(paragraphs).toHaveCount(1);
  await expect(field.getByRole("button", { name: "Undo" })).toBeDisabled();
  await expect(field).toHaveJSProperty("value", saved);
  await paragraphs.first().click();
  await insertText(page, "Outside the list");
  await expect(paragraphs.first()).toHaveText("Outside the list");
  expect(errors).toEqual([]);
});

test("cutting and pasting a selected image preserves the attachment reference", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const field = document.createElement("aster-rich-text") as import("@getaster/elements-preview/rich-text").RichTextField;
    field.id = "image-move";
    field.formats = ["image"];
    field.value = '<p>Earlier</p><p><img src="attachment:screen" alt="Screenshot"></p><p>Later</p>';
    const response = await fetch("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZQAAAAASUVORK5CYII=");
    const png = await response.blob();
    field.attachments = { referenceSchemes: ["attachment"], resolve: () => png,
      upload: async () => { field.dataset.reuploaded = "true"; return "attachment:duplicate"; } };
    document.body.prepend(field);
  });
  const field = page.locator("#image-move");
  const editor = field.getByRole("textbox");
  const image = editor.getByRole("img", { name: "Screenshot" });
  await expect(image).toHaveAttribute("src", /^blob:/u);
  await expect(image).toHaveAttribute("draggable", "false");
  await editor.locator(".aster-rich-image-preview").click();
  const clipboard = await editor.evaluate(node => {
    const data = new DataTransfer();
    const cut = new ClipboardEvent("cut", { clipboardData: data, bubbles: true, cancelable: true });
    if (!cut.clipboardData) Object.defineProperty(cut, "clipboardData", { value: data });
    node.dispatchEvent(cut);
    return cut.clipboardData!.getData("text/html");
  });
  expect(clipboard).toContain('src="attachment:screen"');
  expect(clipboard).not.toContain("blob:");
  await expect(image).toHaveCount(0);
  await editor.getByText("Later", { exact: true }).click();
  await editor.press("End");
  await pasteHtml(editor, clipboard, "Screenshot");
  await expect(image).toBeVisible();
  await expect(field).not.toHaveAttribute("data-reuploaded");
  const value = await field.evaluate((element: import("@getaster/elements-preview/rich-text").RichTextField) => element.value);
  expect(value.indexOf("Later")).toBeLessThan(value.indexOf("attachment:screen"));
  expect(value).toContain('alt="Screenshot"');

  await page.evaluate(() => {
    const target = document.createElement("aster-rich-text") as import("@getaster/elements-preview/rich-text").RichTextField;
    target.id = "other-policy";
    target.formats = ["image"];
    target.attachments = { referenceSchemes: ["other"] };
    document.body.prepend(target);
  });
  const target = page.locator("#other-policy").getByRole("textbox");
  await target.click();
  await pasteHtml(target, clipboard, "Screenshot");
  await expect(target).toHaveText("Screenshot");
  await expect(target.locator("img")).toHaveCount(0);
});

test("typing after a final code block, quote or list starts a plain paragraph", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  const field = page.locator("#attachments aster-rich-text");
  const editor = field.getByRole("textbox");
  const endings = [
    { html: "<pre>Command</pre>", text: "Command" },
    { html: "<blockquote><p>Quote</p></blockquote>", text: "Quote" },
    { html: "<ol><li><p>Item</p></li></ol>", text: "Item" },
  ];
  for (const ending of endings) {
    await field.evaluate((element: RichTextField, html) => {
      element.formats = ["codeBlock", "blockquote", "orderedList"];
      element.value = html;
    }, ending.html);
    await expect(editor.getByText(ending.text, { exact: true })).toBeVisible();
    const last = editor.locator(":scope > p").last();
    await expect(last).toHaveText("");
    await last.click();
    await insertText(page, "Continuation");
    await expect(last).toHaveText("Continuation");
    await expect(field).toHaveJSProperty("value", ending.html + "<p>Continuation</p>");
  }
});

test("rich attachments preserve references and keep previews out of the draft", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/playground/rich-text.html");
  await expect(page.getByRole("textbox", { name: "Customer request draft" })).toBeVisible();
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui-rich-text.js" as string);
    const png = await (await fetch("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jPZQAAAAASUVORK5CYII=")).blob();
    const calls = { uploads: [] as string[], resolutions: 0 };
    const field = document.createElement("aster-rich-text");
    const policy = {
      referenceSchemes: ["attachment"],
      upload: async (file: File, context: { progress: (value: number) => void }) => {
        calls.uploads.push(file.name);
        context.progress(25);
        if (file.name === "reject.log") throw new Error("Log exceeds the size limit.");
        return "attachment:" + file.name;
      },
      resolve: () => { calls.resolutions++; return png; },
    };
    Object.assign(field, { id: "attachment-field", formats: ["image", "link"], settings: { label: "Attachments" }, attachments: policy });
    document.body.replaceChildren(field);
    Object.assign(window, { attachmentTest: { calls, lib, png, policy } });
  });
  const field = page.locator("#attachment-field");
  const editor = field.getByRole("textbox", { name: "Attachments" });
  await expect(field.getByRole("button", { name: "Insert or edit image" })).toBeVisible();
  await editor.evaluate(node => {
    const { png } = (window as any).attachmentTest;
    const data = new DataTransfer();
    data.items.add(new File([png], "screen.png", { type: "image/png" }));
    const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    if (!event.clipboardData?.files.length) Object.defineProperty(event, "clipboardData", { value: data });
    node.dispatchEvent(event);
  });
  const image = editor.locator("img");
  await expect(image).toHaveAttribute("src", /^blob:/);
  await expect(image).toHaveAttribute("alt", "screen.png");
  const stored = await field.evaluate(element => (element as any).value);
  expect(stored).toContain('src="attachment:screen.png"');
  expect(stored).toContain('alt="screen.png"');
  expect(stored).not.toContain("blob:");
  const originalUrl = (await image.getAttribute("src"))!;
  await field.getByRole("button", { name: "Undo" }).click();
  await expect(image).toHaveCount(0);
  await expect.poll(() => page.evaluate(async url => {
    try { await fetch(url); return true; } catch { return false; }
  }, originalUrl)).toBe(false);
  await field.getByRole("button", { name: "Redo" }).click();
  await expect(image).toHaveAttribute("src", /^blob:/);
  expect(await page.evaluate(() => (window as any).attachmentTest.calls.resolutions)).toBe(1);

  await editor.focus();
  await editor.evaluate(node => {
    const paragraph = node.querySelector("p")!;
    const end = paragraph.childNodes.length;
    document.getSelection()!.setBaseAndExtent(paragraph, end, paragraph, end);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await field.getByRole("button", { name: "Insert or edit image" }).click();
  await expect(page.getByRole("dialog", { name: "Image" })).toBeVisible();
  await page.getByLabel("Upload files").setInputFiles({ name: "notes.log", mimeType: "text/plain", buffer: Buffer.from("log") });
  await expect.poll(() => field.evaluate(element => (element as any).value)).toContain("attachment:notes.log");
  const linkParagraph = editor.locator("p:has(img) + p");
  await expect(linkParagraph.getByRole("link", { name: "notes.log" })).toBeVisible();
  await expect(editor.locator("p").last()).toHaveText("");
  await editor.evaluate(node => {
    const data = new DataTransfer();
    data.items.add(new File(["log"], "reject.log", { type: "text/plain" }));
    const box = node.getBoundingClientRect();
    node.dispatchEvent(new DragEvent("drop", { dataTransfer: data, clientX: box.x + 2, clientY: box.y + 2, bubbles: true, cancelable: true }));
  });
  await expect(field.getByRole("status")).toContainText("Log exceeds the size limit.");
  expect(await page.evaluate(() => (window as any).attachmentTest.calls.uploads)).toEqual(["screen.png", "notes.log", "reject.log"]);

  const markdown = await field.evaluate(element => {
    const { lib, policy } = (window as any).attachmentTest;
    const markdown = lib.richHtmlToMarkdown((element as any).value, policy);
    const reader = document.createElement("aster-rich-markdown");
    Object.assign(reader, { id: "reader", attachments: policy,
      value: markdown + "\n\n![External image](https://example.invalid/private.png)" });
    document.body.append(reader);
    return markdown;
  });
  expect(markdown).toContain("attachment:screen.png");
  expect(markdown).toContain("[notes.log](attachment:notes.log)");
  expect(markdown).not.toContain("blob:");
  const reader = page.locator("#reader");
  await expect(reader.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(reader.getByRole("button", { name: "notes.log" })).toBeVisible();
  await expect(reader.getByRole("link", { name: "External image" })).toHaveAttribute("href", "https://example.invalid/private.png");
  const converted = await page.evaluate(() => {
    const { lib, policy } = (window as any).attachmentTest;
    return [
      lib.markdownToRichHtml("![Screenshot](attachment:screen.png)", ["image"], policy),
      lib.markdownToRichHtml("[Text](attachment:example.log)", ["link"], policy),
      lib.markdownToRichHtml("[Text](javascript:blocked)", ["link"], policy),
    ];
  });
  expect(converted[0]).toContain('<img src="attachment:screen.png"');
  expect(converted[1]).toContain('href="attachment:example.log"');
  expect(converted[2]).toBeUndefined();
  expect(errors).toEqual([]);
});

test("uploaded images split a list paragraph and keep failed previews visible", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await expect(page.getByRole("textbox", { name: "Customer request draft" })).toBeVisible();
  await page.evaluate(async () => {
    const lib = await import("/lib/aster-ui-rich-text.js" as string);
    const editor = document.createElement("aster-rich-text");
    const preview = document.createElement("aster-rich-markdown");
    const policy = {
      referenceSchemes: ["attachment"],
      upload: async (file: File) => "attachment:" + file.name,
      resolve: (reference: string, { kind }: { kind: "image" | "link" }) => {
        if (kind === "link") {
          (window as any).linkResolutions.push(reference);
          return "https://example.invalid/download";
        }
        return new Promise<Blob>((_resolve, reject) => { (window as any).imageRejections.push(reject); });
      },
    };
    const value = '<ol start="3"><li><p>Before <strong>AB</strong> after</p></li><li><p>Last</p></li></ol>';
    Object.assign(editor, { id: "split-draft", value, formats: ["bold", "orderedList", "image", "link"], attachments: policy });
    Object.assign(preview, { id: "image-reader", value: "![screen.png](attachment:screen.png) ![Copy](attachment:screen.png) [Open original](attachment:screen.png)", attachments: policy });
    document.body.replaceChildren(editor, preview);
    Object.assign(window, { splitDraft: { lib, policy }, imageRejections: [], linkResolutions: [] });
  });
  const field = page.locator("#split-draft");
  const textbox = field.getByRole("textbox");
  await textbox.focus();
  await textbox.evaluate(node => {
    const text = node.querySelector("strong")!.firstChild!;
    document.getSelection()!.setBaseAndExtent(text, 1, text, 1);
  });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const pasteFile = async (name: string, mimeType: string) => textbox.evaluate((node, { name, mimeType }) => {
    const data = new DataTransfer();
    data.items.add(new File(["synthetic"], name, { type: mimeType }));
    const event = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    if (!event.clipboardData?.files.length) Object.defineProperty(event, "clipboardData", { value: data });
    node.dispatchEvent(event);
  }, { name, mimeType });
  await pasteFile("screen.png", "image/png");
  const paragraphs = textbox.locator("li").first().locator("p");
  await expect(paragraphs).toHaveCount(3);
  await expect(paragraphs.first()).toHaveText("Before A");
  await expect(paragraphs.last()).toHaveText("B after");
  await expect(textbox.locator("li")).toHaveCount(2);
  await expect(textbox.locator("ol")).toHaveAttribute("start", "3");
  await expect(paragraphs.nth(1)).toContainText("screen.png");
  await expect(paragraphs.nth(1)).toContainText("Loading image");
  const reader = page.locator("#image-reader");
  await expect(reader).toContainText("Loading image");
  await page.evaluate(() => {
    for (const reject of (window as any).imageRejections) reject(new Error("File removed"));
  });
  await expect(paragraphs.nth(1)).toContainText("Image unavailable");
  await expect(paragraphs.nth(1)).toContainText("screen.png");
  await expect(reader).toContainText("Image unavailable");
  await expect(field.getByRole("status")).toContainText("1 image could not be loaded.");
  await expect(reader.getByRole("status")).toContainText("2 images could not be loaded.");
  await reader.getByRole("button", { name: "Open original" }).click();
  await expect(reader.getByRole("link", { name: "Open attachment" })).toHaveAttribute("href", "https://example.invalid/download");
  expect(await page.evaluate(() => (window as any).linkResolutions)).toEqual(["attachment:screen.png"]);
  expect(await page.evaluate(() => (window as any).imageRejections.length)).toBe(2);

  const roundTrip = await field.evaluate(element => {
    const { lib, policy } = (window as any).splitDraft;
    const formats = (element as any).formats;
    const markdown = lib.richHtmlToMarkdown((element as any).value, policy);
    return {
      markdown,
      html: lib.markdownToRichHtml(markdown, formats, policy),
      statusInset: Math.round(element.querySelector("[role=status]")!.getBoundingClientRect().left - element.getBoundingClientRect().left),
    };
  });
  expect(roundTrip.markdown).toContain("   ![screen.png](attachment:screen.png)");
  expect(roundTrip.html).toContain('<ol start="3">');
  expect(roundTrip.html.match(/<li>/g)).toHaveLength(2);
  expect(roundTrip.statusInset).toBeGreaterThan(6);

  await field.getByRole("button", { name: "Undo" }).click();
  await expect(textbox.locator("li").first().locator("p")).toHaveCount(1);
  await field.getByRole("button", { name: "Redo" }).click();
  await expect(paragraphs).toHaveCount(3);
  await expect(paragraphs.nth(1)).toContainText("Image unavailable");
  expect(await page.evaluate(() => (window as any).imageRejections.length)).toBe(2);

  await field.evaluate(element => {
    const parent = element.parentElement!;
    const after = element.nextSibling;
    element.remove();
    parent.insertBefore(element, after);
  });
  await expect(paragraphs.nth(1)).toContainText("Loading image");
  await expect.poll(() => page.evaluate(() => (window as any).imageRejections.length)).toBe(3);
  await page.evaluate(() => (window as any).imageRejections[2](new Error("File still missing")));
  await expect(paragraphs.nth(1)).toContainText("Image unavailable");

  const placeCaret = async (selector: string, atEnd: boolean) => {
    await textbox.focus();
    await textbox.evaluate((node, { selector, atEnd }) => {
      const target = node.querySelector(selector)!;
      const range = document.createRange();
      range.selectNodeContents(target);
      range.collapse(!atEnd);
      const selection = document.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
    }, { selector, atEnd });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await placeCaret("li:first-child p:last-child", true);
  await pasteFile("first.log", "text/plain");
  await expect(textbox.getByRole("link", { name: "first.log" })).toBeVisible();
  await placeCaret("li:first-child p:last-child", true);
  await pasteFile("second.log", "text/plain");
  await expect(paragraphs.last()).toHaveText("B after first.log second.log");

  await field.evaluate(element => {
    Object.assign(element, { formats: ["heading", "codeBlock", "image"], value: "<h2>Heading</h2><pre>log content</pre>" });
  });
  await expect(textbox.getByRole("heading", { name: "Heading" })).toBeVisible();
  await placeCaret("h2", false);
  await pasteFile("after-heading.png", "image/png");
  await expect(textbox.locator("h2 + p")).toContainText("after-heading.png");
  await placeCaret("pre", false);
  await pasteFile("after-code.png", "image/png");
  await expect(textbox.locator("pre + p")).toContainText("after-code.png");
  await expect(textbox.locator("pre")).toHaveText("log content");
});

test("attachments respect editor lifetime and keep remote and embedded media inert", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await expect(page.getByRole("textbox", { name: "Customer request draft" })).toBeVisible();
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const field = document.createElement("aster-rich-text");
    const pending: { finish?: (reference: string) => void; signal?: AbortSignal } = {};
    const attachments = {
      referenceSchemes: ["attachment"],
      upload: (_file: File, { signal, progress }: { signal: AbortSignal; progress: (percent: number) => void }) => {
        pending.signal = signal;
        progress(40);
        return new Promise<string>(finish => { pending.finish = finish; });
      },
    };
    Object.assign(field, { id: "upload-test", formats: ["link", "image"], attachments, value: "<p>Start</p>" });
    const reader = document.createElement("aster-rich-markdown");
    Object.assign(reader, { id: "unresolved-reader", attachments, value:
      "![Remote](https://example.invalid/image.png) ![Private](attachment:private) [Log](attachment:log)" });
    document.body.replaceChildren(field, reader);
    (window as any).attachmentPending = pending;
  });
  const field = page.locator("#upload-test");
  const editor = field.getByRole("textbox");
  const drop = () => editor.evaluate(node => {
    const data = new DataTransfer();
    data.items.add(new File(["hello"], "debug.log", { type: "text/plain" }));
    const bounds = node.getBoundingClientRect();
    const event = new DragEvent("drop", { dataTransfer: data, clientX: bounds.x + 8, clientY: bounds.y + 8,
      bubbles: true, cancelable: true });
    node.dispatchEvent(event);
    return event.defaultPrevented;
  });
  expect(await drop()).toBe(true);
  await expect(field.getByRole("status")).toContainText("40%");
  await page.setViewportSize({ width: 375, height: 760 });
  await page.emulateMedia({ forcedColors: "active" });
  const cancel = field.getByRole("button", { name: "Cancel uploads" });
  await expect(cancel).toBeVisible();
  await editor.focus();
  await editor.press("Tab");
  await expect(cancel).toBeFocused();
  await field.evaluate(element => { (element as any).value = "<p>Replacement</p>"; });
  await expect(editor).toContainText("Replacement");
  const stopped = await page.evaluate(() => {
    const pending = (window as any).attachmentPending;
    pending.finish("attachment:rejected");
    return pending.signal.aborted;
  });
  expect(stopped).toBe(true);
  await expect(field).toHaveJSProperty("value", "<p>Replacement</p>");
  await editor.focus();
  await pasteHtml(editor,
    '<p>Caption<img src="data:image/png;base64,c2NyZWVu"><img src="blob:https://example.invalid/test"></p>', "Caption");
  await expect(editor).toContainText("Caption");
  await expect(field.getByRole("status")).toContainText("Embedded images were skipped");
  await expect(editor.locator("img")).toHaveCount(0);
  await field.evaluate(element => { (element as any).formats = []; });
  await expect(field.getByRole("button", { name: "Insert or edit image" })).toHaveCount(0);
  expect(await drop()).toBe(true);
  await expect(field.getByRole("status")).toContainText("Files cannot be attached here.");
  const reader = page.locator("#unresolved-reader");
  await expect(reader.locator("img")).toHaveCount(0);
  await expect(reader.getByRole("link", { name: "Remote" })).toHaveAttribute("href", "https://example.invalid/image.png");
  await expect(reader.getByText(/Private.*Log/)).toBeVisible();
  await expect(reader.getByRole("button", { name: "Log" })).toHaveCount(0);
});

test("private downloads still work after browser activation expires", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  await expect(page.getByRole("textbox", { name: "Customer request draft" })).toBeVisible();
  await page.evaluate(async () => {
    await import("/lib/aster-ui-rich-text.js" as string);
    const reader = document.createElement("aster-rich-markdown");
    let archiveAttempts = 0;
    Object.assign(reader, {
      id: "download-reader",
      value: "[Trace log](attachment:trace.log) [Archive URL](attachment:archive)",
      attachments: {
        referenceSchemes: ["attachment"],
        resolve: async (reference: string) => {
          if (reference.endsWith("archive") && ++archiveAttempts === 1) throw new Error("Temporary failure");
          await new Promise(resolve => setTimeout(resolve, reference.endsWith("trace.log") ? 1600 : 5500));
          return reference.endsWith("trace.log")
            ? new Blob(["Trace"], { type: "text/plain" })
            : "https://example.invalid/archive.zip";
        },
      },
    });
    document.body.append(reader);
  });
  const reader = page.locator("#download-reader");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    reader.getByRole("button", { name: "Trace log" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("Trace log");
  const archive = reader.getByRole("button", { name: "Archive URL" });
  await archive.click();
  await expect(reader.getByRole("status")).toHaveText("This attachment could not be opened.");
  await archive.click();
  const ready = reader.getByRole("link", { name: "Open attachment" });
  await expect(ready).toHaveAttribute("href", "https://example.invalid/archive.zip", { timeout: 10_000 });
  await expect(ready).toHaveAttribute("target", "_blank");
});

test("Wordgard edits through Form, obeys read-only and restores saved text", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto("/playground/rich-text.html");
  const summary = page.getByRole("textbox", { name: "Summary" });
  const field = page.locator("aster-rich-text").filter({ has: summary });
  await expect(summary).toHaveAccessibleDescription(/short description/);
  await expect(field.getByRole("button", { name: "Bold" })).toBeVisible();
  await expect(field.getByRole("button", { name: "Code block" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Numbered list" })).toHaveCount(1);

  await page.getByRole("button", { name: "Make read-only" }).click();
  await expect(summary).toHaveAttribute("aria-readonly", "true");
  await expect(field.getByRole("button")).toHaveCount(0);
  await summary.focus();
  await insertText(page, "Blocked.");
  await expect(summary).not.toContainText("Blocked.");
  await page.getByRole("button", { name: "Edit article" }).click();
  await expect(summary).toHaveAttribute("contenteditable", "true");

  await summary.focus();
  await page.keyboard.press("End");
  await field.getByRole("button", { name: "Bold" }).click();
  await insertText(page, " Important.");
  await expect(summary.locator("strong")).toHaveText(["Billing", " Important."]);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();

  await summary.focus();
  await page.keyboard.press("End");
  await insertText(page, " Draft.");
  await expect(summary).toContainText("Draft.");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(summary).not.toContainText("Draft.");
  await expect(summary).toContainText("Important.");

  await summary.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await expect(summary).toHaveText("");
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(summary).toHaveAttribute("aria-invalid", "true");
  await expect(summary).toHaveAccessibleDescription(/Write a short summary/);
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(summary).toHaveAttribute("aria-invalid", "false");
  expect(errors).toEqual([]);
});

test("a rich Form field can undo and redo heading changes and keep code whitespace", async ({ page }) => {
  const errors: Error[] = [];
  page.on("pageerror", error => errors.push(error));
  await page.goto("/playground/rich-text.html");
  const instructions = page.getByRole("textbox", { name: "Instructions" });
  const field = page.locator("aster-rich-text").filter({ has: instructions });
  const undo = field.getByRole("button", { name: "Undo", exact: true });
  const redo = field.getByRole("button", { name: "Redo", exact: true });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await instructions.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await insertText(page, "Invoice check");
  const style = field.getByRole("button", { name: /^Text style/ });
  await style.press("Enter");
  await expect(page.getByRole("menuitemradio", { name: "Paragraph" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitemradio", { name: "Heading 2" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(instructions.locator("h2")).toHaveText("Invoice check");
  await expect(style).toHaveAttribute("aria-expanded", "false");
  await undo.click();
  await expect(instructions.locator("h2")).toHaveCount(0);
  await redo.click();
  await expect(instructions.locator("h2")).toHaveText("Invoice check");

  await instructions.focus();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await insertText(page, "curl --head https://example.invalid");
  await field.getByRole("button", { name: "Code block" }).click();
  await expect(instructions.locator("pre")).toHaveText("curl --head https://example.invalid");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await insertText(page, "  Exit code 0");
  const savedCode = "<h2>Invoice check</h2><pre>curl --head https://example.invalid\n  Exit code 0</pre>";
  await expect(field).toHaveJSProperty("value", savedCode);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();
  await instructions.focus();
  await page.keyboard.press("End");
  await insertText(page, " draft");
  await expect(instructions).toContainText("draft");
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(instructions).not.toContainText("draft");
  await expect(field).toHaveJSProperty("value", savedCode);
  await page.locator("aster-form").evaluate(async element => {
    const form = element as Form;
    const edit = form.model!;
    const key = edit.key.peek()!;
    await edit.ctx.reload(edit.entitySet, key);
    const reopened = new (edit.constructor as typeof EditModel)(edit.ctx, edit.entitySet, key);
    form.model = reopened;
  });
  await expect(field).toHaveJSProperty("value", savedCode);
  await expect(instructions.locator("pre")).toContainText("Exit code 0");
  expect(errors).toEqual([]);
});

test("keyboard formatting keeps the selection and Form describes saved text as prose", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  const summary = page.getByRole("textbox", { name: "Summary" });
  const field = page.locator("aster-rich-text").filter({ has: summary });
  const toolbar = field.getByRole("toolbar", { name: "Text formatting" });
  const bold = toolbar.getByRole("button", { name: "Bold" });
  const italic = toolbar.getByRole("button", { name: "Italic" });
  const clear = toolbar.getByRole("button", { name: "Clear inline formatting" });

  await summary.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await insertText(page, "ABCD");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Alt+F10");
  await expect(bold).toBeFocused();
  await expect(toolbar.locator("[tabindex='0']")).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("ArrowRight");
  await expect(italic).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(bold).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(summary).toBeFocused();
  await expect(field).toHaveJSProperty("value", "<p><strong>ABCD</strong></p>");

  await page.keyboard.press("End");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Alt+F10");
  await page.keyboard.press("End");
  await expect(clear).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(summary).toBeFocused();
  await page.keyboard.press("Alt+F10");
  await expect(clear).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field).toHaveJSProperty("value", "<p><strong>AB</strong>CD</p>");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).toHaveJSProperty("value", "<p><strong>ABCD</strong></p>");

  const saved = "Find and save a copy of an invoice from Billing.";
  await expect(summary).toHaveAccessibleDescription(`A short description for search results. Changed, not saved yet; was ${saved}`);
  await expect(page.getByRole("button", { name: `Revert Summary to ${saved}` })).toBeVisible();
});

test("pasting formatted mail keeps its content through Undo, Redo and Save", async ({ page }) => {
  await page.goto("/playground/rich-text.html");
  const instructions = page.getByRole("textbox", { name: "Instructions" });
  const field = page.locator("aster-rich-text").filter({ has: instructions });
  await instructions.focus();
  const previous = await field.evaluate(element => (element as HTMLElement & { value: string }).value);
  await page.keyboard.press("ControlOrMeta+a");
  await pasteHtml(instructions, '<p class="MsoNormal" style="color:#4472c4">From support: <b>Save the invoice.</b></p>'
    + '<p class="MsoNormal" style="margin:0">Then <i style="color:red">check</i> <span style="font-weight:700;color:blue">the</span> status.</p>',
    "From support: Save the invoice.\nThen check the status.");
  const pasted = "<p>From support: <strong>Save the invoice.</strong></p><p>Then <em>check</em> <strong>the</strong> status.</p>";
  await expect(field).toHaveJSProperty("value", pasted);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(field).toHaveJSProperty("value", previous);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(field).toHaveJSProperty("value", pasted);
  await page.getByRole("button", { name: "Save article" }).click();
  await expect(page.getByText("Article saved.")).toBeVisible();
  await page.getByRole("button", { name: "Make read-only" }).click();
  await expect(instructions.locator("strong")).toHaveText(["Save the invoice.", "the"]);
  await expect(instructions.locator("em")).toHaveText("check");
  await expect(instructions.locator("[style]")).toHaveCount(0);
});

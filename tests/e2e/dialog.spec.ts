import type { Dialog } from "@getaster/elements";
import { expect, pageUrl, test } from "./cdp";

for (const width of [1280, 320]) {
  test(`dialog body aligns with the heading at ${width}px and can reach the panel edges`, async ({ page }) => {
    await page.setViewportSize({ width, height: 720 });
    await page.goto(pageUrl("/playground/composition.html"));
    await page.evaluate(async () => {
      const { html } = await import("/lib/aster-ui.js" as string);
      const dialog = document.createElement("aster-dialog") as Dialog;
      dialog.title = "Incoming file";
      dialog.content = html`<div id="file-details">Choose where to save the file.</div>`;
      dialog.footer = html`<button type="button">Save</button>`;
      document.body.append(dialog);
      dialog.show();
    });

    const dialog = page.getByRole("dialog", { name: "Incoming file" });
    await expect(dialog.getByRole("heading", { name: "Incoming file" })).toBeVisible();
    const measure = () => dialog.evaluate(native => {
      const panel = native.querySelector(".aster-dialog-panel")!.getBoundingClientRect();
      const heading = native.querySelector("h2")!.getBoundingClientRect();
      const body = native.querySelector("#file-details")!.getBoundingClientRect();
      const footer = native.querySelector(".aster-dialog-footer")!;
      const save = footer.querySelector("button")!.getBoundingClientRect();
      // Whole pixels: engines differ in the sub-pixel noise of the same layout.
      return Object.fromEntries(Object.entries({
        start: body.left - panel.left,
        end: panel.right - body.right,
        headingOffset: heading.left - panel.left,
        footerOffset: panel.right - save.right,
        spaceAfterHeading: body.top - heading.bottom,
        spaceBeforeFooter: footer.getBoundingClientRect().top - body.bottom,
        panelWidth: panel.width,
      }).map(([key, value]) => [key, Math.round(value)])) as Record<"start" | "end" | "headingOffset" | "footerOffset" | "spaceAfterHeading" | "spaceBeforeFooter" | "panelWidth", number>;
    });

    const padded = await measure();
    expect(padded.start).toBeCloseTo(padded.headingOffset, 0);
    expect(padded.end).toBeCloseTo(padded.footerOffset, 0);
    expect(padded.start).toBeGreaterThan(0);
    expect(padded.end).toBeGreaterThan(0);
    expect(padded.spaceAfterHeading).toBeGreaterThan(0);
    expect(padded.spaceBeforeFooter).toBeGreaterThan(0);
    expect(padded.panelWidth).toBeLessThan(width);

    await dialog.evaluate(native => {
      (native.closest("aster-dialog") as Dialog).bodyLayout = "edge-to-edge";
    });
    await expect.poll(measure).toMatchObject({
      start: 0,
      end: 0,
      spaceAfterHeading: 0,
      spaceBeforeFooter: 0,
      headingOffset: padded.headingOffset,
      footerOffset: padded.footerOffset,
    });
  });
}

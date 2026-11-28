import { expect, pageUrl, test } from "./cdp.ts";
import { NOW } from "./fixtures.ts";

test("narrow grid cards place the named selection checkbox beside the record", async ({ page }) => {
  await page.goto(pageUrl(`/?memory&debug&clients=200&time=200&now=${NOW}#time`));
  const grid = page.locator("aster-grid.time-grid");
  const card = grid.locator(".aster-grid-row[data-key]").first();
  await expect(card).toBeVisible();
  await grid.evaluate((element) => {
    (element as HTMLElement & { selectionColumn: boolean }).selectionColumn = true;
    element.style.width = "540px";
  });
  const checkbox = card.getByRole("checkbox", { name: /^Select / });
  await expect(checkbox).toBeVisible();
  const selection = card.locator(".aster-grid-select");
  expect(await selection.evaluate((element) => getComputedStyle(element, "::before").content)).toBe("none");

  const check = (await checkbox.boundingBox())!;
  const fields = card.locator('[role="gridcell"]:not(.aster-grid-select)');
  const firstField = (await fields.nth(0).boundingBox())!;
  expect(check.x + check.width).toBeLessThan(firstField.x);
  expect(check.y + check.height / 2).toBeGreaterThan(firstField.y);
  expect(check.y + check.height / 2).toBeLessThan(firstField.y + firstField.height);
  const secondField = (await fields.nth(1).boundingBox())!;
  expect(firstField.width).toBeGreaterThan(0);
  expect(secondField.x).toBe(firstField.x);
  expect(secondField.width).toBe(firstField.width);
  expect(secondField.y).toBeGreaterThanOrEqual(firstField.y + firstField.height);

  await checkbox.click();
  await expect(card).toHaveAttribute("aria-selected", "true");
});

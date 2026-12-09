// The connected-charts guide's line-chart recipe, run as written against the mock service.
import { expect, test, type Locator, type Page } from "@playwright/test";

const FIXTURE = {
  metadata: {
    $Version: "4.01",
    $EntityContainer: "R.Container",
    R: {
      DailyTotal: {
        $Kind: "EntityType",
        $Key: ["day"],
        day: { $Type: "Edm.Date" },
        revenue: { $Type: "Edm.Decimal", $Nullable: true, $Precision: 12, $Scale: 2 },
        target: { $Type: "Edm.Decimal", $Precision: 12, $Scale: 2 },
      },
      Container: { $Kind: "EntityContainer", DailyTotals: { $Collection: true, $Type: "R.DailyTotal" } },
    },
  },
  data: {
    // 28 October to 11 December: days on both sides of the recipe's window, and one day without revenue.
    DailyTotals: Array.from({ length: 45 }, (_, i) => {
      const day = new Date(Date.UTC(2026, 9, 28 + i)).toISOString().slice(0, 10);
      return { day, revenue: day === "2026-11-20" ? null : 1000 + i * 25 + (i % 5) * 40, target: 1500 };
    }),
  },
};

async function mountRecipe(page: Page, failing: boolean): Promise<Locator> {
  await page.goto("/playground/composition.html");
  await page.evaluate(async ({ fixture, failing }) => {
    const lib = await import("/lib/aster-ui.js" as string);
    const mockLib = await import("/lib/aster-ui-mock.js" as string);
    const mock = await mockLib.createMockService({ ...fixture, wasm: new URL("/lib/odata_mock.wasm", location.href) });
    const ctx = await lib.DataContext.connect((request: { url?: string }) =>
      failing && String(request.url ?? "").startsWith("DailyTotals") ? Promise.reject(new Error("offline")) : mock.transport(request));
    const { computed, html, echartsAdapter, echartsColors } = lib;
    const host = document.createElement("aster-component") as HTMLElement & Record<string, unknown>;
    host.style.cssText = "display:block; width:640px; height:280px;";
    document.body.append(host);

    // From docs/guide/connected-charts.md, "Recipe: a line chart over a collection".
    const days = ctx.collection({
      set: "DailyTotals",
      filter: { op: "and", args: [
        { op: "ge", field: "day", value: "2026-11-06" },
        { op: "lt", field: "day", value: "2026-12-06" },
      ] },
      orderBy: [{ field: "day" }],
      select: ["day", "revenue", "target"],
    });
    days.loadAll().catch(() => {});
    const rows = computed(() => days.complete.value ? days.items.value : []);
    const figure = (value: unknown) => value === null ? null : Number(value);
    host.label = "Revenue against target, 6 November to 5 December";
    host.alternative = () => html`<table>
      <caption>Daily revenue and target</caption>
      <thead><tr><th scope="col">Day</th><th scope="col">Revenue</th><th scope="col">Target</th></tr></thead>
      <tbody>${days.complete.value
        ? rows.value.map((row: Record<string, unknown>) => html`<tr><td>${row.day}</td><td>${row.revenue ?? "No figure"}</td><td>${row.target ?? "No figure"}</td></tr>`)
        : html`<tr><td colspan="3">${days.status.value === "error" ? "Unable to load the daily totals." : "Loading the daily totals…"}</td></tr>`}</tbody>
    </table>`;
    host.adapter = echartsAdapter({
      load: () => import("/playground/vendor/echarts.js" as string),
      updateMode: "merge",
      option(environment: unknown) {
        const colors = echartsColors(environment);
        const axis = { axisLabel: { color: colors.muted }, axisLine: { lineStyle: { color: colors.rule } } };
        const line = (id: string, name: string, field: string, color: string, type: string) => ({
          id, name, type: "line", showSymbol: false,
          data: rows.value.map((row: Record<string, unknown>) => [row.day, figure(row[field])]),
          lineStyle: { color, type, width: 2 }, itemStyle: { color },
        });
        return {
          grid: { left: 56, right: 16, top: 36, bottom: 32 },
          legend: { top: 0, textStyle: { color: colors.text } },
          xAxis: { type: "time", ...axis },
          yAxis: { type: "value", ...axis, splitLine: { lineStyle: { color: colors.rule } } },
          series: [
            line("revenue", "Revenue", "revenue", colors.accent, "solid"),
            line("target", "Target", "target", colors.muted, "dashed"),
          ],
        };
      },
    });
  }, { fixture: FIXTURE, failing });
  return page.getByRole("region", { name: "Revenue against target, 6 November to 5 December" });
}

/** The long drawn lines: whether each is dashed, and how many runs it has. */
const lines = (region: Locator) => region.locator("svg path").evaluateAll(els => els
  .filter(el => (el.getAttribute("d") ?? "").length > 120)
  .map(el => ({ dashed: el.getAttribute("stroke-dasharray") !== null, runs: (el.getAttribute("d")!.match(/M/g) ?? []).length })));

test("the line-chart recipe draws thirty days, with a gap where revenue is missing", async ({ page }) => {
  const region = await mountRecipe(page, false);
  const rows = region.locator("tbody tr");
  await expect(rows).toHaveCount(30);
  await expect(rows.first()).toContainText("2026-11-06");
  await expect(rows.last()).toContainText("2026-12-05");
  await expect(rows.filter({ hasText: "2026-11-20" })).toContainText("No figure");
  await expect.poll(() => lines(region)).toEqual([{ dashed: false, runs: 2 }, { dashed: true, runs: 1 }]);
  await expect(region.locator("svg text", { hasText: /^Revenue$/ })).toHaveCount(1);
  await expect(region.locator("svg text", { hasText: /^Target$/ })).toHaveCount(1);
});

test("the line-chart recipe says when the range can't load and draws no line", async ({ page }) => {
  const region = await mountRecipe(page, true);
  await expect(region.locator("tbody")).toHaveText("Unable to load the daily totals.");
  expect(await lines(region)).toEqual([]);
});

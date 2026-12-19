// Fund performance against a benchmark: sparklines and status icons in a grid, and a line chart for the selected fund.
import { DataContext, PageScope, Selection } from "@getaster/data";
import { echartsAdapter, echartsColors, provideScope } from "@getaster/elements";
import { computed } from "@preact/signals-core";
import { html } from "lit-html";
import { createMockService } from "@getaster/mock";

const metadata = { $Version: "4.01", $EntityContainer: "T.Container", T: {
  Fund: { $Kind: "EntityType", $Key: ["id"], "@AsterData.TitleField": "name", id: { $Type: "Edm.Int32" }, name: {}, sector: {},
    latest: { $Type: "Edm.Decimal", $Nullable: true, $Precision: 10, $Scale: 2 },
    gap: { $Type: "Edm.Decimal", $Nullable: true, $Precision: 10, $Scale: 2 },
    position: {}, asOf: { $Type: "Edm.Date", $Nullable: true } },
  Price: { $Kind: "EntityType", $Key: ["id"], id: { $Type: "Edm.Int32" }, fundId: { $Type: "Edm.Int32" }, month: { $Type: "Edm.Date" },
    fund: { $Type: "Edm.Decimal", $Nullable: true, $Precision: 10, $Scale: 2 },
    benchmark: { $Type: "Edm.Decimal", $Nullable: true, $Precision: 10, $Scale: 2 } },
  Container: { $Kind: "EntityContainer", Funds: { $Collection: true, $Type: "T.Fund" }, Prices: { $Collection: true, $Type: "T.Price" } },
} };

// Value of 100 invested in July 2025, month by month to December 2026. A month with no published figure is null.
const MONTHS = Array.from({ length: 18 }, (_, i) => new Date(Date.UTC(2025, 6 + i, 1)).toISOString().slice(0, 10));
const FUNDS = [
  { name: "Alder Equity Fund", sector: "Equity", edge: 0.35, missing: [6, 7] },
  { name: "Birch Bond Fund", sector: "Bonds", edge: -0.3, missing: [11] },
  { name: "Cedar Income Fund", sector: "Income", edge: 0.08, missing: [17] },
  { name: "Elm Global Fund", sector: "Equity", edge: -0.45, missing: [3], benchmarkMissing: [9] },
  { name: "Maple Balanced Fund", sector: "Mixed", edge: 0.5, missing: [] },
  { name: "Rowan Small-Cap Fund", sector: "Equity", edge: 0.02, missing: [14] },
];
const two = value => value.toFixed(2);
const prices = [];
const funds = FUNDS.map((spec, index) => {
  const series = MONTHS.map((month, i) => {
    const benchmark = 100 + i * 0.9 + 3 * Math.sin(i * 0.7 + index);
    const fund = benchmark + spec.edge * i + 1.4 * Math.sin(i * 1.3 + index * 2);
    return { month, fund: spec.missing.includes(i) ? null : fund, benchmark: spec.benchmarkMissing?.includes(i) ? null : benchmark };
  });
  for (const [i, row] of series.entries()) prices.push({ id: index * 100 + i + 1, fundId: index + 1, month: row.month, fund: row.fund === null ? null : two(row.fund), benchmark: row.benchmark === null ? null : two(row.benchmark) });
  // The status compares the latest month where both figures exist.
  const last = series.at(-1);
  const comparable = series.findLast(row => row.fund !== null && row.benchmark !== null);
  const gap = comparable.fund - comparable.benchmark;
  const awaiting = last.fund === null;
  const position = awaiting ? "awaiting" : Math.abs(gap) < 0.5 ? "level" : gap > 0 ? "ahead" : "behind";
  const latest = series.findLast(row => row.fund !== null);
  return { id: index + 1, name: spec.name, sector: spec.sector, latest: two(latest.fund), gap: two(gap), position, asOf: comparable.month };
});

const mock = await createMockService({ metadata, data: { Funds: funds, Prices: prices }, wasm: new URL("../lib/odata_mock.wasm", document.baseURI) });
const ctx = await DataContext.connect(request => mock.transport(request));
const scope = new PageScope(undefined, { ctx });
provideScope(document.querySelector("main"), scope);

const monthName = iso => new Date(`${iso}T00:00:00Z`).toLocaleString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
const figure = value => value === null || value === undefined ? null : Number(value);

// The page loads the whole price history once and groups it by fund; the grid does not carry a series.
const history = ctx.collection({ set: "Prices", orderBy: [{ field: "fundId" }, { field: "month" }], pageSize: 200 });
history.loadAll().catch(() => {});
const byFund = computed(() => {
  const groups = new Map();
  if (!history.complete.value) return groups;
  for (const row of history.items.value) (groups.get(row.fundId) ?? groups.set(row.fundId, []).get(row.fundId)).push(row);
  return groups;
});

const collection = ctx.collection({ set: "Funds", orderBy: [{ field: "id" }] });
const selection = new Selection(ctx.store, collection);

// A status icon says where the fund stands; its reason is the hover and keyboard text.
const POSITIONS = {
  ahead: { status: "ok", word: "Ahead" },
  level: { status: "info", word: "Level" },
  behind: { status: "warning", word: "Behind" },
  awaiting: { status: "pending", word: "Awaiting" },
};
const reasonFor = entity => {
  const gap = Number(entity.gap);
  const points = `${Math.abs(gap).toFixed(2)} points`;
  switch (entity.position) {
    case "ahead": return `${entity.name} is ${points} above its benchmark at ${monthName(entity.asOf)}`;
    case "behind": return `${entity.name} is ${points} below its benchmark at ${monthName(entity.asOf)}`;
    case "level": return `${entity.name} is within half a point of its benchmark at ${monthName(entity.asOf)}`;
    default: return `The latest fund figure is not published yet. The comparison is from ${monthName(entity.asOf)}, when it was ${points} ${gap >= 0 ? "above" : "below"} its benchmark`;
  }
};

const fieldPresentation = { fields: {
  latest: { display: ({ entity, value }) => {
    const rows = byFund.value.get(entity.id) ?? [];
    return html`<span class="fund-latest"><span>${value}</span>
      <aster-sparkline .label=${`${entity.name}, value of 100 invested, July 2025 to December 2026`} .values=${rows.map(row => row.fund)}
        .tone=${"trend"} .labels=${{ empty: "no figures yet" }}></aster-sparkline></span>`;
  } },
  position: { display: ({ entity }) => {
    const position = POSITIONS[entity.position];
    return html`<span class="fund-position"><aster-status-icon .status=${position.status} .labelled=${false} .reason=${reasonFor(entity)}></aster-status-icon>${position.word}</span>`;
  } },
} };

const grid = document.querySelector("#funds");
Object.assign(grid, { ctx, collection, selection, label: "Funds", fieldPresentation,
  view: { columns: ["name", "sector", "latest", "gap", "position"].map(field => ({ field })), sort: [{ field: "id" }], filters: {}, frozen: 0 },
  presentation: { columns: {
    name: { title: "Fund" },
    sector: { title: "Sector" },
    latest: { title: "Value of 100 invested", hint: "Value of 100 invested in July 2025, with its trend. A month without a figure breaks the line." },
    gap: { title: "Versus benchmark (points)", hint: "Fund value less benchmark value in the latest month with both figures", format: { kind: "number", maximumFractionDigits: 2, minimumFractionDigits: 2 } },
    position: { title: "Against benchmark" },
  } } });

// The line chart: two series, with null for a month without a figure so ECharts leaves a gap.
const chosen = computed(() => selection.selected.value);
const rows = computed(() => chosen.value ? byFund.value.get(chosen.value.id) ?? [] : []);
const host = document.querySelector("#performance");
const title = computed(() => chosen.value ? `${chosen.value.name} against its benchmark, July 2025 to December 2026` : "Fund against benchmark");
const labelNow = () => { host.label = title.value; };
labelNow();
// aster-allow native-table: the chart's data view is a few static rows; aster-grid draws a Collection of records and this table follows the chart's loaded range
host.alternative = () => html`<table><caption>${chosen.value ? `${chosen.value.name}: value of 100 invested, by month` : "Choose a fund"}</caption>
  <thead><tr><th scope="col">Month</th><th scope="col">Fund</th><th scope="col">Benchmark</th></tr></thead>
  <tbody>${history.complete.value
    ? rows.value.map(row => html`<tr><td>${monthName(row.month)}</td><td>${row.fund ?? "No figure"}</td><td>${row.benchmark ?? "No figure"}</td></tr>`)
    : html`<tr><td colspan="3">${history.status.value === "error" ? "Unable to load the price history." : "Loading the price history…"}</td></tr>`}</tbody></table>`;
host.adapter = echartsAdapter({
  load: () => import("./vendor/echarts.js"),
  updateMode: "merge",
  option(environment) {
    labelNow();
    const colors = echartsColors(environment);
    const axis = { axisLabel: { color: colors.muted }, axisLine: { lineStyle: { color: colors.rule } } };
    // Symbols keep a lone month between two gaps visible. The dash separates the series without colour.
    const line = (id, name, field, color, type, width) => ({ id, name, type: "line", showSymbol: true, symbolSize: 5, connectNulls: false,
      data: rows.value.map(row => [row.month, figure(row[field])]), lineStyle: { color, type, width }, itemStyle: { color } });
    return {
      grid: { left: 48, right: 16, top: 36, bottom: 32 },
      legend: { top: 0, textStyle: { color: colors.text } },
      xAxis: { type: "time", ...axis },
      yAxis: { type: "value", scale: true, ...axis, splitLine: { lineStyle: { color: colors.rule } } },
      series: [line("fund", "Fund", "fund", colors.accent, "solid", 3), line("benchmark", "Benchmark", "benchmark", colors.muted, "dashed", 2)],
    };
  },
});

if (new URLSearchParams(location.search).has("debug")) globalThis.trendsDemo = { ctx, selection, host, history };
window.addEventListener("pagehide", () => { ctx.release(history); ctx.release(collection); }, { once: true });

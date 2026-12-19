# Connect a chart to application data

[Open the charts explorer](../examples/charts.html) to filter a grid from a chart, share selected devices and update values through the data context. The example uses an injected ECharts adapter; the chart package remains optional.

## Install and bundle ECharts

The runnable example has three source layers. You can inspect all three in the [explorer](../examples/charts.html): `echarts-entry.ts` loads the vendor, `echarts-adapter.ts` implements the lifecycle, and `components.js` supplies queries, chart options and actions.

Install the optional vendor package in the application that owns the chart:

```bash
bun add echarts
```

Create a vendor entry point that exports the ECharts API required by the adapter. The actual entry used by the preview is:

<!--echarts-entry-source-->

In this repository, `bun run site` bundles that entry as `playground/vendor/echarts.js`. For a standalone application with the entry at `src/echarts.ts`, the equivalent browser bundle command is:

```bash
bun build ./src/echarts.ts --target browser --minify --outfile ./public/vendor/echarts.js
```

Serve the result over HTTP. A plain browser does not resolve the bare package import `"echarts"` by itself; the bundler resolves it. The entry’s type-only Aster import is erased from the emitted JavaScript.

## Inject the loader and bind the options

The application imports Aster’s public adapter helper and injects the vendor module:

```javascript
import { echartsAdapter, echartsColors } from "../lib/aster-ui.js";

host.adapter = echartsAdapter({
  load: () => import("./vendor/echarts.js"),
  updateMode: "merge",
  option(environment) {
    const colors = echartsColors(environment);
    const rows = groups.rows.value ?? [];
    return {
      xAxis: { type: "category", data: rows.map(row => row.value) },
      yAxis: { type: "value" },
      series: [{
        id: "platform-counts",
        type: "bar",
        data: rows.map(row => ({ name: String(row.value), value: row.count })),
        itemStyle: { color: colors.accent },
      }],
    };
  },
});
```

Here `host` is an `aster-component` element and `groups` is a grouped query created through the data context. The complete example handles its loading/error states and accessible data table too. Reading signals inside `option` makes those reads part of the host’s reactive update; the application does not need to call `setOption` after every write.

## Recipe: a line chart over a collection

Aster UI has no built-in line chart; use the adapter. This recipe charts daily
revenue against a target over thirty days. It draws only once the whole range
has loaded, because a line over part of the range would join days that haven't
arrived yet. For one small trend in text or a grid cell, use
[`aster-sparkline`](../reference/#class:Sparkline) instead.
[Show trends and status](trends-and-status.md) compares the options and links a
[working example](../playground/trends.html) with gaps, sparklines and status icons.

```javascript
import { computed } from "@preact/signals-core";
import { html } from "lit-html";
import { echartsAdapter, echartsColors } from "@getaster/elements";

// Thirty days: the start is included, the end is not. Edm.Date values arrive
// as "YYYY-MM-DD" text and Edm.Decimal values as exact decimal text.
const days = ctx.collection({
  set: "DailyTotals",
  filter: { op: "and", args: [
    { op: "ge", field: "day", value: "2026-11-06" },
    { op: "lt", field: "day", value: "2026-12-06" },
  ] },
  orderBy: [{ field: "day" }],
  select: ["day", "revenue", "target"],
});
// A failure shows through days.status and days.error; call loadAll again to retry.
days.loadAll().catch(() => {});
const rows = computed(() => days.complete.value ? days.items.value : []);
// null stays null, so ECharts leaves a gap instead of drawing a zero.
const figure = value => value === null ? null : Number(value);

const host = document.querySelector("#revenue"); // an aster-component
host.label = "Revenue against target, 6 November to 5 December";
host.alternative = () => html`<table>
  <caption>Daily revenue and target</caption>
  <thead><tr><th scope="col">Day</th><th scope="col">Revenue</th><th scope="col">Target</th></tr></thead>
  <tbody>${days.complete.value
    ? rows.value.map(row => html`<tr><td>${row.day}</td><td>${row.revenue ?? "No figure"}</td><td>${row.target ?? "No figure"}</td></tr>`)
    : html`<tr><td colspan="3">${days.status.value === "error" ? "Unable to load the daily totals." : "Loading the daily totals…"}</td></tr>`}</tbody>
</table>`;
host.adapter = echartsAdapter({
  load: () => import("./vendor/echarts.js"),
  updateMode: "merge",
  option(environment) {
    const colors = echartsColors(environment);
    const axis = { axisLabel: { color: colors.muted }, axisLine: { lineStyle: { color: colors.rule } } };
    const line = (id, name, field, color, type) => ({
      id, name, type: "line", showSymbol: false,
      data: rows.value.map(row => [row.day, figure(row[field])]),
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
```

The recipe expects one row per day. Loading every returned record can't
supply a day the source has no row for, and on a time axis the line simply
joins that day's neighbours. If days can be missing, fill in the dates before
charting, with `null` measures so they show as gaps. The series differ in dash
as well as colour, so the legend works without colour. The table is the
accessible alternative: it carries every value and the loading or error state,
and the host shows it in forced colours. Because the option function reads
`rows`, the chart redraws when the range finishes loading or a record changes.
ECharts adds zoom (`dataZoom`), more series, stacking and export when the chart
needs them.

## What the adapter actually does

The explorer now shows the actual adapter implementation, including its vendor API calls. Follow these points through `echarts-adapter.ts`:

1. `mount` awaits the injected loader, checks for cancellation, then calls `runtime.init(node, …)` to create the SVG chart.
2. It registers a chart `click` listener that delegates to the application’s callback.
3. `update` reads the application’s complete options and calls `chart.setOption`. It applies theme colours and the motion preference, and calls `chart.resize` when the observed dimensions change.
4. Hidden or forced-colour presentation uses the host’s alternative view. A locale change recreates the vendor instance.
5. `dispose` unregisters the listener with `off`, then disposes the owned chart instance.

These are the same operations a custom adapter would implement for another visualization library. The helper packages them for ECharts; its source makes the integration explicit.

## Give vendor content a lifecycle

`aster-component` is a `ComponentHost`. It owns a stable surface for vendor content and calls the adapter’s mount, reactive update, resize, visibility and disposal hooks. Let the adapter own its vendor instance, and keep application data in public Aster models.

The example sets `host.adapter = echartsAdapter(...)` with a lazy `load` function. The optional vendor chunk is built from `apps/showcase/src/examples/charts/vendor/echarts.ts`; it is not part of the core Aster UI module. The source selector includes the application integration, vendor entry, Aster adapter implementation, HTML and shared presentation files. The optional ECharts package itself is a separate dependency.

## Make query scope explicit

The platform chart uses grouped server aggregates over the matching query. Its HTML table can choose a platform and publish that choice to `SharedFilters`; the grid follows the resulting query. The chart excludes its own platform choice when asking for category totals, so the other categories remain available.

The cost chart shows the first loaded devices. Its caption says so; it does not claim to summarize every unloaded row. Decide whether a visualization needs exact server aggregates, a bounded loaded window, or a separate server query before choosing its data source.

## Share selection and writes

The cost chart’s data table and the grid use the same `Selection`. Data actions target the selected records when there are picks and otherwise target the displayed records. Writes go through `DataContext`, updating the shared record store and the views that read it.

Keep click handlers at the adapter boundary and translate chart-specific events into public selection or filter operations. Other components should not need to understand the vendor’s series or event format.

## Include accessible alternatives and motion preferences

Supply a meaningful host label and an HTML alternative that exposes the data and equivalent actions. A chart should not be the only way to select a device or filter a category. The example keeps those tables available alongside the visualization.

The adapter receives theme and reduced-motion settings. This example uses
`updateMode: "merge"`, a stable series ID and stable data names so ECharts can
transition individual bars. It keeps the last grouped result visible during a
same-query refresh (including its accessible table) and reserves axis headroom for small count changes. Adding a
Linux device updates the Linux total while the other platform bars stay in place.
The totals still come from a server aggregate refresh; the demo does not guess
aggregate values locally. Record-level cost edits follow the shared record store.
See [ECharts data transitions](https://echarts.apache.org/handbook/en/how-to/animation/transition/)
for its named-data diff behavior.

Merge mode replaces the series list by ID, removing absent series while retaining
matching series. Omitted option fields on matching components keep their ECharts
values; explicitly clear them or use the default `updateMode: "replace"` for a
complete configuration reset. This example requests short update animations;
the adapter disables them for reduced motion. Test changing the scheme, resizing, hiding, showing and remounting, because those operations often expose vendor lifecycle bugs.

## Apply the same contract to another library

The totals table uses Aster's `ProgressStatus`: quick refreshes stay silent,
slower refreshes show “Updating totals…” and then “Totals updated” for any
remaining minimum visible time. Its real `aria-busy` state changes immediately.
Use [shared progress policy](progress-status.html) to customise timing across
the application, a region or an individual control.

For D3 or another renderer, implement the same public host lifecycle: mount inside the provided surface, react to model changes, resize from the host’s measurements and dispose owned listeners, observers and asynchronous work. Keep the accessible alternative and data ownership decisions independent of that renderer.

See [ComponentHost](../reference/#class:ComponentHost), the [adapter and D3 recipe](../reference/#group:components), [DataContext](../reference/#class:DataContext) and [SharedFilters](../reference/#class:SharedFilters).

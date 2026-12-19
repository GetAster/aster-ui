# Show trends and status

Aster UI ships three pieces for showing how something is going. Use them before
drawing your own SVG: they are themed, keyboard and screen-reader friendly, and
work in forced colours.

| You want to show | Use | Needs |
| --- | --- | --- |
| One small trend beside a name or number, in text, a list or a grid cell | [`aster-sparkline`](../reference/#class:Sparkline) | Nothing extra |
| Where something stands: OK, warning, error, information, pending, unknown | [`aster-status-icon`](../reference/#class:StatusIcon), or a grid value map | Nothing extra |
| A chart with axes, a legend, several series or zoom, such as a fund against its benchmark | An ECharts line chart in [`aster-component`](../reference/#class:ComponentHost) | The optional `echarts` package |

[Open the working example](../playground/trends.html): fund performance against
a benchmark, with a sparkline and a status icon in each grid row and a line
chart of the chosen fund. Its source is the template to copy.

## A sparkline for a word-sized trend

Give it the numbers oldest first and a label. `tone: "trend"` colours it by
whether the last value improved on the first; set `direction` to
`"lowerIsBetter"` for churn or open tickets. A `null` value is a gap: the line
breaks there, and a month with no figure is never drawn as zero.

```javascript
const trend = document.createElement("aster-sparkline");
Object.assign(trend, { label: "Alder Equity Fund, value of 100 invested", values: [100, 101.2, null, 103.9, 105.1], tone: "trend" });
```

In a grid, a column's `fieldPresentation` `display` callback returns the
sparkline for each row. The grid does not load the series; supply the numbers
from a query the page already runs, as the example does with one collection of
monthly prices grouped by fund. The sparkline's accessible name is its label
followed by the first, last, lowest and highest values, so the trend is never
carried by the line alone. See [Sparkline](../reference/#class:Sparkline).

## A status icon for where something stands

Its shape and colour both change, so it reads without colour, and its accessible
name is the status word. Set `label` for a more useful name ("Ahead of
benchmark") and `reason` for the why. The reason is the hover text, the accessible
description, and it makes the icon focusable so keyboard users reach it.

```javascript
const flag = document.createElement("aster-status-icon");
Object.assign(flag, { status: "warning", label: "Behind benchmark", reason: "2.1 points below its benchmark at December 2026" });
// Beside a visible word: the reason names the icon, and the word says the status.
Object.assign(flag, { labelled: false });
```

When the status word is shown beside the icon, as in the example, set
`labelled: false`. The reason then names the icon instead of describing it, so
a screen reader announces the status once (from the word) and the reason once
(from the icon).

For a column whose stored value maps directly to a status, a grid value map's
`status` draws the icon without any code, and an entry shown as both icon and
text behaves the same way. Use a `display` callback, as the example does, when
the reason depends on the record. A `reason` makes one tab stop per icon, so in
a long list put the reasons in the record's detail view. See
[StatusIcon](../reference/#class:StatusIcon) and
[ValueMapValue](../reference/#type:ValueMapValue).

## A line chart when you need axes and series

Aster UI has no built-in line chart. `aster-component` hosts one from the
optional ECharts package through `echartsAdapter`, so the chart library is not
part of the core download. The adapter draws in the theme's colours; read them
with `echartsColors` and give each series a different dash as well as a colour.

1. Install ECharts in the application that owns the chart (`bun add echarts`) and
   bundle a small vendor entry. [Connect a chart to application data](connected-charts.md#install-and-bundle-echarts)
   shows the entry and the build command.
2. Load it lazily with `echartsAdapter({ load: () => import("./vendor/echarts.js"), option })`.
3. Put a `null` where a figure is missing. ECharts leaves a gap, and the example
   sets `connectNulls: false` and shows the points, so a single month between two
   gaps is still visible. Do not fill the gap with zero or the previous value
   unless the chart says it does.

[A line chart over a collection](connected-charts.md#recipe-a-line-chart-over-a-collection)
is the minimal recipe.

### If the package is not installed

The page keeps working. When the vendor module cannot load, the host shows
"Visualisation unavailable." with a Retry visualisation button, and its data table
stays on the page. Sparklines and status icons do not use ECharts, so they are
unaffected. Test this path by blocking the vendor file in your browser.

### Make the numbers available

A chart is a picture, so the host hides it from assistive technology and exposes
an `alternative` in its place: set `host.label` to say what the chart shows and
`host.alternative` to a function returning the table of the same values, with
"No figure" where there is none. The table is on the page for everyone, and
stays usable in forced colours. See
[the component host](../reference/#class:ComponentHost) and
[accessible alternatives](connected-charts.md#include-accessible-alternatives-and-motion-preferences).

## Choosing between them

- Many rows, one trend each: a sparkline in the grid, and a chart for the row the
  person chooses.
- A status the person must not miss: the status icon, with the word beside it.
- The same figures in a chart and a table: keep the table; do not make the chart
  the only place a value appears.

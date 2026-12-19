# Trends and status

Start with [trends.js](trends.js) and [trends.html](trends.html). Fund performance against a benchmark: a grid of funds with a sparkline and a status icon in each row, and a line chart of the selected fund with its accessible data table. The line chart uses the optional ECharts package; everything else works without it.

Build from the repository root with `bun run site`. The example runs at
`/playground/trends.html`; its public filenames are declared in
`apps/showcase/build/assets.ts`. Package imports resolve through the static
site's import map.

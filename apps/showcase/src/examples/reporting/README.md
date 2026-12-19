# Grouped reports

Start with [reporting.js](reporting.js) and [reporting.html](reporting.html). The page owns grouping controls and export actions over a shared query. Server aggregates and paging stay in the data layer. The grouping and Online only controls change the grid inside `deliberate()`, so the rows move or crossfade to their new places; Live updates has another user change costs on screen, which never moves anything with motion.

Build from the repository root with `bun run site`. The example runs at
`/playground/reporting.html`; its public filenames are declared in
`apps/showcase/build/assets.ts`. Package imports resolve through the static
site's import map. YAML, where present, is compiled to JSON during the build.


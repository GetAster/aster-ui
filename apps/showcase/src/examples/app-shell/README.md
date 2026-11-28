# Plain and window shells

[app-shell.html](app-shell.html) and [app-shell.js](app-shell.js) present one
device screen in both application shells described in the
[app shells guide](../../../../../docs/guide/app-shells.md). The stylesheet in
the HTML is the pattern; the Shell choice and its `?shell=` parameter exist
only so the example can compare the two.

Build from the repository root with `bun run site`. The example runs at
`/playground/app-shell.html`. The checks are in `tests/e2e/app-shell.spec.ts`.

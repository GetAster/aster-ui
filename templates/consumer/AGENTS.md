# AGENTS.md

This application is built with Aster UI. Read the `aster-ui` skill before
changing a screen; `bun install` places it in `.claude/skills/aster-ui` and
`.agents/skills/aster-ui`.

- Before adding a new feature or capability, search the Showcase examples for
  prior art by the task the user wants to accomplish: the Working examples in
  https://ui.getaster.now/llms.txt. Inspect the closest one, check what the
  installed version supports, and reuse the framework behaviour where it fits.
- Every screen reads its records through the `DataContext`, including mockups
  and prototypes. Add data to the mock's metadata and seed in `src/mock.ts`;
  never put records into an element or write a static table.
- Leave paging, sorting, filtering, selection, drafts, validation and refresh
  after save to the data layer: collections, `Selection`, `PageScope` and
  `EditModel`.
- Use Grid's `selectionColumn: true` when the grid needs visible row selection.
  Start with row expansion for compact record details. Use a resizable Split
  for stacked or side-by-side details. See the
  [connected views guide](https://ui.getaster.now/docs/guide/connected-views.md#choose-the-detail-layout).
- Configure elements through properties (`props:` in YAML, `.prop=${}` in
  lit-html), never attributes. Use Aster elements, not native or hand-made
  controls, and style with theme tokens.
- Look up the API in `node_modules/@getaster/elements/custom-elements.json` and
  the packages' `.d.ts` files rather than guessing.
- Give every working screen a second pass
  from a person's goal. Try the task, a detour and recovery. Check action placement,
  familiar icons, feedback, optional grid columns and counts in the user's words.
  Fix friction and repeat the task before handoff.
- Before handing work back, run `bun run typecheck`, `bun run lint` and
  `bun run build`, and try the screen in the browser.

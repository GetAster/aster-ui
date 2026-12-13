# Aster React and TypeScript starter

Run `bun install` at the repository root, then run
`bun run --cwd apps/react-starter dev --port 4297`. The demo uses the
repository's prebuilt mock WebAssembly engine. Run
`bun run --cwd apps/react-starter build` for a production build.

The Issues route uses React controls and the headless data hooks. The
Workspace route loads Aster styles and custom elements on demand. It
renders a typed JSX grid, React cell, toolbar and detail content, and a
complete Aster Composite whose form edits are reflected in a React status
message. Both grids share one collection and selection.

In an application, replace the mock fixture with a data context using
`fetchTransport` against your Aster Web Data service.

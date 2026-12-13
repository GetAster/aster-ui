# Next.js with Aster UI

Run `bun install` at the repository root, then run
`bun run --cwd apps/react-next dev --port 4298`. Configure
`ASTER_ODATA_URL` for an Aster Web Data service exposing an `Issues` entity
set with a key and a `title` string. The default `/odata` is a same-origin
deployment path. A cross-origin service needs to allow the app origin.
The service URL is visible to the browser. Keep credentials and any REST
adaptation in the server's service and authentication configuration.

`src/app/page.tsx` renders the server shell. `src/app/issues.tsx` is the client
boundary. It creates the data context and registers custom elements in an
effect, then borrows the context to render the grid and a React selection
notice. Only the service URL crosses from server to client. The loading
message renders on both the server and the first client render. Leaving the
route aborts a pending connection and disposes the context and collection.

Load the Aster theme, base and component styles from the root layout as
shown. For app-owned styles, use existing Aster theme variables such as
`--aster-text` and `--aster-page`.

Run `bun run --cwd apps/react-next build` for a production build.

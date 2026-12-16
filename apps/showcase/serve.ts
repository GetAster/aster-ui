// The Aster demo: `bun run dev`, then open http://localhost:4173/.
import { rmSync } from "node:fs";
import { restoreDirSelectorsInCss } from "../../packages/docs/src/build/direction-selectors.ts";
import index from "./index.html";

const wasm = new URL("../../packages/mock/wasm/odata_mock.wasm", import.meta.url);
const workerEntry = new URL("./src/workspace/mock-worker.ts", import.meta.url).pathname;

/** The mock's worker, bundled on each request so edits show on reload. */
async function worker(): Promise<Response> {
  const built = await Bun.build({ entrypoints: [workerEntry], target: "browser" });
  if (!built.success) return new Response(built.logs.join("\n"), { status: 500 });
  return new Response(built.outputs[0], { headers: { "content-type": "text/javascript" } });
}
const port = Number(process.env.PORT ?? 4173);

// Bun's dev server bundles the page (bunfig.toml hides `:dir()` and the logical
// offsets from its CSS lowering) and serves its assets itself, so the
// stylesheets can only be restored in transit. The dev server listens on a
// private socket; the public server relays requests and the HMR socket to it
// and restores the stylesheets, as the production build does.
const socket = `${process.env.TMPDIR ?? "/tmp"}/aster-showcase-dev-${port}.sock`;
rmSync(socket, { force: true });
const inner = Bun.serve({
  unix: socket,
  development: process.env.NODE_ENV !== "production",
  routes: {
    "/": index,
    "/odata_mock.wasm": () => new Response(Bun.file(wasm), { headers: { "content-type": "application/wasm" } }),
    "/mock-worker.js": worker,
  },
});
import.meta.hot?.dispose(() => inner.stop(true));
const cleanup = () => { inner.stop(true); rmSync(socket, { force: true }); };
process.on("exit", cleanup);
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => process.exit(0));

type Relay = { path: string; upstream?: WebSocket; queued: (string | Buffer | ArrayBuffer)[] };

const server = Bun.serve<Relay>({
  port,
  async fetch(req, server) {
    const url = new URL(req.url);
    if (req.headers.get("upgrade")?.toLowerCase() === "websocket") {
      return server.upgrade(req, { data: { path: url.pathname + url.search, queued: [] } }) ? undefined : new Response("Upgrade failed", { status: 400 });
    }
    const response = await fetch(`http://localhost${url.pathname}${url.search}`, {
      unix: socket,
      method: req.method,
      headers: req.headers,
      body: req.body,
      redirect: "manual",
    });
    if (!response.headers.get("content-type")?.startsWith("text/css")) return response;
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    return new Response(restoreDirSelectorsInCss(await response.text()), { status: response.status, headers });
  },
  websocket: {
    open(ws) {
      const upstream = new WebSocket(`ws+unix://${socket}:${ws.data.path}`);
      ws.data.upstream = upstream;
      upstream.binaryType = "arraybuffer";
      upstream.onopen = () => ws.data.queued.splice(0).forEach((m) => upstream.send(m));
      upstream.onmessage = (event) => ws.send(event.data as string | ArrayBuffer);
      upstream.onclose = () => ws.close();
    },
    message(ws, message) {
      const { upstream } = ws.data;
      if (upstream?.readyState === WebSocket.OPEN) upstream.send(message);
      else ws.data.queued.push(message);
    },
    close(ws) {
      ws.data.upstream?.close();
    },
  },
});
console.log(`Aster demo on ${server.url}`);

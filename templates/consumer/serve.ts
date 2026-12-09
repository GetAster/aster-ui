import { existsSync, watch } from "node:fs";
import { fileURLToPath } from "node:url";
import index from "./index.html";

// The mock package ships its engine at wasm/odata_mock.wasm. A page asks for
// the documented root-relative route; this server reads the installed file.
const wasm = Bun.file(fileURLToPath(import.meta.resolve("@getaster/mock/wasm/odata_mock.wasm")));
const port = Number(process.env.PORT ?? 4200);

// With ASTER_ODATA_URL set, keep src/metadata.json current from that service and
// src/aster-model.d.ts (the entity types) in step with it.
// ASTER_ODATA_HEADERS holds request headers, one "Name: value" per line.
// `bun --hot` re-runs this file on each edit; the marker keeps one watcher.
const service = process.env.ASTER_ODATA_URL;
const watching = globalThis as { __asterModel?: unknown };
if (service && !watching.__asterModel) {
  const headers = (process.env.ASTER_ODATA_HEADERS ?? "").split("\n").map((line) => line.trim()).filter(Boolean);
  watching.__asterModel = Bun.spawn(
    ["bun", "run", "aster-model", "pull", service, "--out", "src/metadata.json", "--watch", "--force", ...headers.flatMap((h) => ["--header", h])],
    { stdout: "inherit", stderr: "inherit" },
  );
  process.on("exit", () => (watching.__asterModel as { kill(): void }).kill());
  // `types` writes nothing when the output is unchanged, so every event is safe to act on.
  const types = () => void Bun.spawn(["bun", "run", "types"], { stdout: "inherit", stderr: "inherit" });
  if (existsSync("src/metadata.json")) types();
  watch("src", (_event, name) => name === "metadata.json" && types());
}

const server = Bun.serve({
  port,
  development: true,
  routes: {
    "/": index,
    "/odata_mock.wasm": () => new Response(wasm, { headers: { "content-type": "application/wasm" } }),
  },
});
console.log(`Aster UI template on ${server.url}`);

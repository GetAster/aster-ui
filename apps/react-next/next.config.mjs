import { fileURLToPath } from "node:url";

export default {
  transpilePackages: ["@getaster/data", "@getaster/elements", "@getaster/react"],
  turbopack: { root: fileURLToPath(new URL("../../", import.meta.url)) },
};

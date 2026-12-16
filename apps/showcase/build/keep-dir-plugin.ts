import { keepDirSelectors } from "../../../packages/docs/src/build/direction-selectors.ts";

// bunfig.toml loads plugins by default export. The dev server's proxy restores
// the stylesheets it serves (apps/showcase/serve.ts).
export default keepDirSelectors;

import { defineConfig } from "tsup";
import packageJson from "./package.json";

export default defineConfig({
  entry: {
    index: "src/index.ts",
    cli: "src/cli/index.ts",
  },
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  shims: true,
  splitting: false,
  sourcemap: true,
  treeshake: true,
  outDir: "dist",
  define: {
    __DXG_VERSION__: JSON.stringify(packageJson.version),
  },
  // Inline embedded templates so they ship with the binary
  loader: {
    ".tpl": "text",
  },
});

import path from "node:path";
import fs from "node:fs";

let cachedRoot: string | null = null;

/**
 * Locates the root of the @dxgjs/cli package by walking up from this file's
 * location until a package.json with name "@dxgjs/cli" is found.
 * Works whether the package is installed normally, npm-linked, or run from source.
 */
export function getPackageRoot(): string {
  if (cachedRoot) return cachedRoot;

  let dir = __dirname;
  const { root } = path.parse(dir);

  while (dir !== root) {
    const pkgPath = path.join(dir, "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
        if (pkg.name === "@dxgjs/cli") {
          cachedRoot = dir;
          return dir;
        }
      } catch {
        // ignore malformed package.json, keep walking up
      }
    }
    dir = path.dirname(dir);
  }

  throw new Error("Could not locate @dxgjs/cli package root from " + __dirname);
}

import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "./context/builder";
import { defaultConfig } from "../config/defaults";
import type { DxgConfig } from "../config/types";
import { getFs } from "../utils/fs";
import { resolvePaths, stripAtPrefix } from "./path-resolver";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

async function project(dirs: string[] = [], files: string[] = []): Promise<string> {
  const fs = await getFs();
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-paths-"));
  created.push(rootPath);
  for (const d of dirs) await fs.ensureDir(path.join(rootPath, d));
  for (const f of files) {
    await fs.ensureDir(path.dirname(path.join(rootPath, f)));
    await fs.writeFile(path.join(rootPath, f), "", "utf-8");
  }
  return rootPath;
}

function contextFor(rootPath: string, config: DxgConfig = defaultConfig) {
  return createBaseContext({ config, rootPath });
}

describe("resolvePaths", () => {
  it("auto-detects src/ as the root when present", async () => {
    const rootPath = await project(["src"]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.rootDir).toBe(path.join(rootPath, "src"));
    expect(paths.appDir).toBe(path.join(rootPath, "src", "app"));
    expect(paths.apiDir).toBe(path.join(rootPath, "src", "app", "api"));
  });

  it("falls back to the project root when src/ is absent", async () => {
    const rootPath = await project([]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.rootDir).toBe(rootPath);
    expect(paths.appDir).toBe(path.join(rootPath, "app"));
  });

  it("honors an explicit root from config over auto-detection", async () => {
    // src/ exists on disk, but config forces "." — config must win.
    const rootPath = await project(["src"]);
    const config: DxgConfig = { ...defaultConfig, paths: { root: "." } };
    const paths = await resolvePaths(contextFor(rootPath, config));

    expect(paths.rootDir).toBe(rootPath);
  });

  it("uses the @/lib alias and strips the @ prefix for the on-disk path", async () => {
    const rootPath = await project(["src", "src/lib"]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.libAlias).toBe("@/lib");
    expect(paths.lib).toBe(path.join(rootPath, "src", "lib"));
  });

  it("derives the ui path as components/ui", async () => {
    const rootPath = await project(["components"]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.ui).toBe(path.join(paths.components, "ui"));
  });

  it("detects an existing globals.css location", async () => {
    const rootPath = await project([], ["src/app/globals.css"]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.globalCss).toBe(
      path.join(rootPath, "src", "app", "globals.css"),
    );
  });

  it("defaults globals.css to the detected root when none exists", async () => {
    const rootPath = await project(["src"]);
    const paths = await resolvePaths(contextFor(rootPath));

    expect(paths.globalCss).toBe(
      path.join(rootPath, "src", "app", "globals.css"),
    );
  });

  it("respects an explicit globalCss path from config", async () => {
    const rootPath = await project([]);
    const config: DxgConfig = {
      ...defaultConfig,
      paths: { globalCss: "styles/main.css" },
    };
    const paths = await resolvePaths(contextFor(rootPath, config));

    expect(paths.globalCss).toBe(path.join(rootPath, "styles", "main.css"));
  });
});

describe("stripAtPrefix", () => {
  it("removes a leading @/ from an alias", () => {
    expect(stripAtPrefix("@/lib")).toBe("lib");
    expect(stripAtPrefix("@/components")).toBe("components");
  });

  it("leaves a plain path untouched", () => {
    expect(stripAtPrefix("lib")).toBe("lib");
  });
});

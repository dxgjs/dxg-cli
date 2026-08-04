// Path resolver — Resolves project paths from dxg.config.ts or auto-detection
// Falls back to Next.js conventions based on actual project structure

import path from "node:path";
import type { ProjectContext } from "./context/types";
import { getFs } from "../utils/fs";

export interface ResolvedPaths {
  /** Absolute path to root source directory */
  rootDir: string;
  /** Absolute path to lib/ */
  lib: string;
  /** The import alias for lib (e.g. @/lib) */
  libAlias: string;
  /** Absolute path to components/ */
  components: string;
  /** The import alias for components (e.g. @/components) */
  componentsAlias: string;
  /** Absolute path to components/ui/ */
  ui: string;
  /** Absolute path to hooks/ */
  hooks: string;
  /** Absolute path to globals.css */
  globalCss: string;
  /** Absolute path to app/ */
  appDir: string;
  /** Absolute path to app/api/ */
  apiDir: string;
}

export async function resolvePaths(
  context: ProjectContext,
): Promise<ResolvedPaths> {
  const paths = context.config.paths ?? {};
  const fs = await getFs();

  // Determine root directory
  let root: string;
  if (paths.root) {
    root = paths.root;
  } else {
    // Auto-detect: check if src/ exists
    const srcDir = path.join(context.rootPath, "src");
    const hasSrcDir = await fs.pathExists(srcDir);
    root = hasSrcDir ? "src" : ".";
  }

  const rootDir = path.join(context.rootPath, root);

  // Determine lib path
  let libRaw: string;
  if (paths.lib) {
    libRaw = paths.lib;
  } else {
    libRaw = await detectBestAlias(context.rootPath, root, "lib", "@/lib");
  }

  // Determine components path
  let componentsRaw: string;
  if (paths.components) {
    componentsRaw = paths.components;
  } else {
    componentsRaw = await detectBestAlias(
      context.rootPath,
      root,
      "components",
      "@/components",
    );
  }

  // Determine hooks path
  let hooksRaw: string;
  if (paths.hooks) {
    hooksRaw = paths.hooks;
  } else {
    hooksRaw = await detectBestAlias(
      context.rootPath,
      root,
      "hooks",
      "@/hooks",
    );
  }

  // Determine globals.css path
  let globalCssRel: string;
  if (paths.globalCss) {
    globalCssRel = paths.globalCss;
  } else {
    globalCssRel = await detectGlobalCss(context.rootPath, root);
  }

  return {
    rootDir,
    lib: path.join(rootDir, stripAtPrefix(libRaw)),
    libAlias: libRaw,
    components: path.join(rootDir, stripAtPrefix(componentsRaw)),
    componentsAlias: componentsRaw,
    ui: path.join(rootDir, stripAtPrefix(componentsRaw), "ui"),
    hooks: path.join(rootDir, stripAtPrefix(hooksRaw)),
    globalCss: path.join(context.rootPath, globalCssRel),
    appDir: path.join(rootDir, "app"),
    apiDir: path.join(rootDir, "app", "api"),
  };
}

/**
 * Detects the best alias for a directory.
 * Checks if the directory exists in root/ or src/, and returns the appropriate alias.
 */
async function detectBestAlias(
  rootPath: string,
  root: string,
  dirName: string,
  defaultAlias: string,
): Promise<string> {
  const fs = await getFs();

  // Check if dir exists in rootDir (e.g. src/lib or ./lib)
  const inRoot = path.join(rootPath, root, dirName);
  if (await fs.pathExists(inRoot)) {
    return defaultAlias; // @/lib or @/components
  }

  // Check if dir exists at project root (e.g. lib/ without src/)
  if (root !== ".") {
    const inBase = path.join(rootPath, dirName);
    if (await fs.pathExists(inBase)) {
      return `@/${dirName}`;
    }
  }

  // Default — will be created by generators
  return defaultAlias;
}

/**
 * Detects the location of globals.css.
 * Checks common locations: src/app/globals.css, app/globals.css, src/styles/globals.css, styles/globals.css
 */
async function detectGlobalCss(
  rootPath: string,
  root: string,
): Promise<string> {
  const fs = await getFs();

  const candidates = [
    root === "." ? "app/globals.css" : `${root}/app/globals.css`,
    root === "." ? "styles/globals.css" : `${root}/styles/globals.css`,
    "app/globals.css",
    "src/app/globals.css",
  ];

  for (const candidate of candidates) {
    if (await fs.pathExists(path.join(rootPath, candidate))) {
      return candidate;
    }
  }

  // Default: app/globals.css in the detected root
  return root === "." ? "app/globals.css" : `${root}/app/globals.css`;
}

export function stripAtPrefix(alias: string): string {
  return alias.replace(/^@\//, "");
}

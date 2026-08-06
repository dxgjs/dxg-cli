// Tailwind CSS detector
// Detects Tailwind version, router type, and existing configuration

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { TailwindVersion } from "../../generators/tailwind/types";
import { getFs } from "../../utils/fs";

/**
 * Detected Tailwind state in the project
 */
export interface TailwindDetectionResult {
  /** Whether Tailwind is configured */
  configured: boolean;
  /** Detected version (v3, v4, or null if not installed) */
  version: TailwindVersion | null;
  /** Path to tailwind.config file (v3 only) */
  configFile?: string;
  /** Whether tailwind.config has valid Next.js content paths (v3 only) */
  hasValidConfig?: boolean;
  /** Whether postcss.config exists AND contains the correct plugin */
  hasPostCSS: boolean;
  /** Path to the global CSS file */
  globalCssFile: string | null;
  /** Whether the global CSS is already imported in the app entry point */
  globalCssImported: boolean;
  /** Router type detected */
  routerType: "app" | "pages" | null;
  /** Entry file that imports the global CSS */
  entryFile: string | null;
}

/**
 * Detects the state of Tailwind CSS in the project.
 */
export async function detectTailwind(
  context: ProjectContext,
): Promise<TailwindDetectionResult> {
  const fs = await getFs();

  const fg = await import("fast-glob");
  const glob = fg.default ?? fg.glob;

  const result: TailwindDetectionResult = {
    configured: false,
    version: null,
    hasPostCSS: false,
    globalCssFile: null,
    globalCssImported: false,
    routerType: null,
    entryFile: null,
  };

  // Read package.json to check installed dependencies
  const packageJsonPath = path.join(context.rootPath, "package.json");
  let allDeps: Record<string, string> = {};

  if (await fs.pathExists(packageJsonPath)) {
    const packageJson = await fs.readJson(packageJsonPath);
    allDeps = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
    };
  }

  // Detect Tailwind version from dependencies
  const hasTailwindV4 = "@tailwindcss/postcss" in allDeps;
  const hasTailwindV3 = "tailwindcss" in allDeps && !hasTailwindV4;

  if (hasTailwindV4) {
    result.configured = true;
    result.version = "v4";
  } else if (hasTailwindV3) {
    result.configured = true;
    result.version = "v3";

    // Look for tailwind config file
    const configFiles = await glob(["tailwind.config.{ts,js,mjs,cjs}"], {
      cwd: context.rootPath,
      onlyFiles: true,
      deep: 1,
    });
    if (configFiles.length > 0) {
      result.configFile = configFiles[0];

      // Verify content has Next.js content paths
      const configContent = await fs.readFile(
        path.join(context.rootPath, configFiles[0]),
        "utf-8",
      );
      result.hasValidConfig =
        configContent.includes("./app/**") ||
        configContent.includes("./pages/**") ||
        configContent.includes("./components/**");
    }
  }

  // Check for PostCSS config
  const postcssFiles = await glob(["postcss.config.{ts,js,mjs,cjs}"], {
    cwd: context.rootPath,
    onlyFiles: true,
    deep: 1,
  });
  result.hasPostCSS = postcssFiles.length > 0;

  // For V4, verify the config actually contains @tailwindcss/postcss
  if (result.version === "v4" && result.hasPostCSS && postcssFiles.length > 0) {
    const postcssContent = await fs.readFile(
      path.join(context.rootPath, postcssFiles[0]),
      "utf-8",
    );
    if (!postcssContent.includes("@tailwindcss/postcss")) {
      result.hasPostCSS = false;
    }
  }

  // For V3, verify PostCSS config contains tailwindcss plugin
  if (result.version === "v3" && result.hasPostCSS && postcssFiles.length > 0) {
    const postcssContent = await fs.readFile(
      path.join(context.rootPath, postcssFiles[0]),
      "utf-8",
    );
    if (!postcssContent.includes("tailwindcss")) {
      result.hasPostCSS = false;
    }
  }

  // Determine router type and locate global CSS
  // Check for App Router
  const appDir = "app";
  const layoutFiles = ["layout.tsx", "layout.ts", "layout.jsx", "layout.js"];
  let foundLayout: string | null = null;

  for (const lf of layoutFiles) {
    const layoutPath = path.join(context.rootPath, appDir, lf);
    if (await fs.pathExists(layoutPath)) {
      foundLayout = lf;
      break;
    }
  }

  // Check for Pages Router
  const pagesDir = "pages";
  const appFiles = ["_app.tsx", "_app.ts", "_app.jsx", "_app.js"];
  let foundApp: string | null = null;

  for (const af of appFiles) {
    const appPath = path.join(context.rootPath, pagesDir, af);
    if (await fs.pathExists(appPath)) {
      foundApp = af;
      break;
    }
  }

  if (foundLayout) {
    result.routerType = "app";
    result.entryFile = path.join(appDir, foundLayout);
    result.globalCssFile = path.join(appDir, "globals.css");
  } else if (foundApp) {
    result.routerType = "pages";
    result.entryFile = path.join(pagesDir, foundApp);
    result.globalCssFile = path.join("styles", "globals.css");
  }

  // Check if global CSS is already imported in the entry file
  if (result.entryFile && result.globalCssFile) {
    const fullEntryPath = path.join(context.rootPath, result.entryFile);

    if (await fs.pathExists(fullEntryPath)) {
      const entryContent = await fs.readFile(fullEntryPath, "utf-8");
      result.globalCssImported = entryContent.includes("globals.css");
    }
  }

  // If global CSS file doesn't exist at the expected location, try to find it
  if (result.globalCssFile) {
    const fullCssPath = path.join(context.rootPath, result.globalCssFile);
    if (!(await fs.pathExists(fullCssPath))) {
      // Try alternative locations
      const cssFiles = await glob(["**/globals.css", "**/global.css"], {
        cwd: context.rootPath,
        ignore: ["node_modules/**", ".next/**", "dist/**"],
        onlyFiles: true,
        // See language-detector.ts: skip unreadable subdirectories
        // instead of throwing on the first EACCES.
        suppressErrors: true,
      });
      if (cssFiles.length > 0) {
        result.globalCssFile = cssFiles[0];
      }
    }
  }

  return result;
}

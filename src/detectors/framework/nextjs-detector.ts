// Next.js framework detector
// Detects Next.js projects by checking config files and dependencies

import path from "node:path";
import type { ProjectContext, FrameworkInfo } from "../../core/context/types";
import type { FrameworkDetector } from "./types";
import { getFs } from "../../utils/fs";

const NEXT_CONFIG_FILES = [
  "next.config.ts",
  "next.config.mjs",
  "next.config.js",
  "next.config.cjs",
];

const NEXT_DEPENDENCY = "next";

export class NextJsDetector implements FrameworkDetector {
  readonly name = "nextjs-detector";
  readonly priority = 100;
  readonly frameworkName = "next";

  async detect(context: ProjectContext): Promise<FrameworkInfo | null> {
    const { rootPath } = context;
    const fs = await getFs();

    // Check for Next.js config files
    const configFile = await this.findConfigFile(rootPath);
    if (!configFile) {
      return null;
    }

    // Check for Next.js dependency in package.json
    const hasNextDep = this.hasNextDependency(context);
    if (!hasNextDep) {
      return null;
    }

    // Determine if the project uses TypeScript
    const hasTsConfig = await fs.pathExists(
      path.join(rootPath, "tsconfig.json"),
    );

    // Determine src directory (Next.js uses src/ or root-level app/ or pages/)
    const srcDir = await this.determineSrcDir(rootPath);

    // Detect router type: App Router if app/ exists, Pages Router if only pages/ exists
    const router = await this.detectRouter(rootPath, srcDir);

    // Extract version from package.json if available
    const version = this.extractVersion(context);

    return {
      name: "next",
      version,
      configFiles: [configFile],
      srcDir,
      isTypeScript: hasTsConfig,
      router,
    };
  }

  apply(context: ProjectContext, result: FrameworkInfo): void {
    context.framework = result;
  }

  private async findConfigFile(rootPath: string): Promise<string | null> {
    const fs = await getFs();

    for (const file of NEXT_CONFIG_FILES) {
      const filePath = path.join(rootPath, file);
      if (await fs.pathExists(filePath)) {
        return file;
      }
    }
    return null;
  }

  private hasNextDependency(context: ProjectContext): boolean {
    const allDeps = {
      ...context.dependencies,
      ...context.devDependencies,
    };
    return NEXT_DEPENDENCY in allDeps;
  }

  private async determineSrcDir(rootPath: string): Promise<string> {
    const fs = await getFs();

    // Next.js convention: check for src/ first
    const srcPath = path.join(rootPath, "src");
    if (await fs.pathExists(srcPath)) {
      return "src";
    }
    // Fallback to root
    return ".";
  }

  /**
   * Detect router type: app/ indicates App Router, pages/ indicates Pages Router.
   * If both exist (migration scenario), App Router takes precedence.
   * Returns "unknown" if neither is found.
   */
  private async detectRouter(
    rootPath: string,
    srcDir: string,
  ): Promise<"app" | "pages" | "unknown"> {
    const fs = await getFs();
    const base = srcDir === "." ? rootPath : path.join(rootPath, srcDir);

    const appDir = path.join(base, "app");
    const pagesDir = path.join(base, "pages");

    const hasApp = await fs.pathExists(appDir);
    const hasPages = await fs.pathExists(pagesDir);

    if (hasApp) return "app";
    if (hasPages) return "pages";
    return "unknown";
  }

  private extractVersion(context: ProjectContext): string | undefined {
    const allDeps = {
      ...context.dependencies,
      ...context.devDependencies,
    };
    return allDeps[NEXT_DEPENDENCY];
  }
}

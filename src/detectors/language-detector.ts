// Language detector
// Determines whether the project uses TypeScript or JavaScript

import path from "node:path";
import type { ProjectContext } from "../core/context/types";
import type { Detector } from "./types";
import { getFs } from "../utils/fs";

export class LanguageDetector implements Detector<"typescript" | "javascript"> {
  readonly name = "language-detector";
  readonly priority = 90;

  async detect(
    context: ProjectContext,
  ): Promise<"typescript" | "javascript" | null> {
    const { rootPath } = context;
    const fs = await getFs();

    // Check for tsconfig.json (strongest signal)
    const hasTsConfig = await fs.pathExists(
      path.join(rootPath, "tsconfig.json"),
    );
    if (hasTsConfig) {
      return "typescript";
    }

    // Check for .ts or .tsx files in source directories
    const hasTsFiles = await this.hasTypeScriptFiles(rootPath);
    if (hasTsFiles) {
      return "typescript";
    }

    // If framework was already detected, respect its setting
    if (context.framework?.isTypeScript) {
      return "typescript";
    }

    return "javascript";
  }

  apply(context: ProjectContext, result: "typescript" | "javascript"): void {
    context.language = result;
  }

  private async hasTypeScriptFiles(rootPath: string): Promise<boolean> {
    const fg = await import("fast-glob");
    const glob = fg.default ?? fg.glob;
    // Tool config files (prisma.config.ts, next.config.ts,
    // tailwind.config.ts, postcss.config.ts, vitest.config.ts, ...) are
    // commonly written in TypeScript even in an otherwise-JavaScript
    // project — Prisma in particular always generates prisma.config.ts
    // regardless of the project's language. Counting them as evidence
    // of a TypeScript *application* would permanently misdetect any
    // project as TypeScript the moment one of these tools is set up.
    const tsFiles = await glob("**/*.{ts,tsx}", {
      cwd: rootPath,
      ignore: [
        "node_modules/**",
        ".next/**",
        "dist/**",
        "build/**",
        "*.config.ts",
        "*.config.mts",
        "*.config.cts",
        ".config/**",
      ],
      onlyFiles: true,
      // Some environments contain subdirectories the current user can't
      // read (e.g. GitHub Actions ubuntu-latest ships a root-owned
      // /tmp/snap-private-tmp). Without this, fast-glob throws on the
      // first EACCES instead of just skipping what it can't access.
      suppressErrors: true,
    });
    return tsFiles.length > 0;
  }
}

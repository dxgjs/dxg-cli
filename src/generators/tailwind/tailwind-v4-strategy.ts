import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { detectTailwind } from "../../detectors/features/tailwind-detector";
import { installDependencies } from "../../installers/dependency-installer";
import { getFs } from "../../utils/fs";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";
import { TemplateEngine } from "../../core/templates/template-engine";

type TailwindDetection = Awaited<ReturnType<typeof detectTailwind>>;

// Dependencies for Tailwind v4 (CSS-first, no config file needed)
export const TAILWIND_V4_DEPENDENCIES = [
  { name: "tailwindcss", version: "latest", dev: true },
  { name: "@tailwindcss/postcss", version: "latest", dev: true },
  { name: "tw-animate-css", version: "latest" },
];

/**
 * Tailwind v4 strategy — CSS-first approach (no tailwind.config.js).
 */
export class TailwindV4Strategy {
  async install(
    context: ProjectContext,
    reporter: StepReporter,
    detection: TailwindDetection,
  ): Promise<void> {
    await installDependencies(TAILWIND_V4_DEPENDENCIES, context, reporter);

    const POSTCSS_V4 = await this.loadTemplate("postcss-v4.js.tpl");

    if (!detection.hasPostCSS) {
      reporter.note("Creating PostCSS configuration...");
      await this.writeFile(context, "postcss.config.mjs", POSTCSS_V4);
    }

    reporter.note("Configuring global styles...");
    await this.addV4Imports(context, detection);
  }

  async repair(
    context: ProjectContext,
    reporter: StepReporter,
    detection: TailwindDetection,
  ): Promise<string[]> {
    const messages: string[] = [];
    const fs = await getFs();

    await installDependencies(TAILWIND_V4_DEPENDENCIES, context, reporter);

    // Ensure PostCSS config exists
    const postcssPath = path.join(context.rootPath, "postcss.config.mjs");
    if (!(await fs.pathExists(postcssPath))) {
      reporter.note("Creating missing PostCSS configuration...");
      const POSTCSS_V4 = await this.loadTemplate("postcss-v4.js.tpl");
      await this.writeFile(context, "postcss.config.mjs", POSTCSS_V4);
      messages.push("Created postcss.config.mjs");
    }

    // Verify @import "tailwindcss" present in globals.css
    if (detection.globalCssFile) {
      const cssPath = path.join(context.rootPath, detection.globalCssFile);
      if (await fs.pathExists(cssPath)) {
        const content = await fs.readFile(cssPath, "utf-8");
        if (!content.includes('@import "tailwindcss"')) {
          messages.push("globals.css missing @import tailwindcss");
          await this.addV4Imports(context, detection);
        } else {
          messages.push("globals.css imports verified");
        }
      }
    }

    return messages;
  }

  async writeFile(
    context: ProjectContext,
    relativePath: string,
    content: string,
  ): Promise<void> {
    const fullPath = path.join(context.rootPath, relativePath);
    await writeTrackedFile(context, fullPath, content);
  }

  private async loadTemplate(name: string): Promise<string> {
    const engine = new TemplateEngine();
    return engine.loadTemplate(`tailwind/${name}`);
  }

  private async addV4Imports(
    context: ProjectContext,
    detection: TailwindDetection,
  ): Promise<void> {
    const fs = await getFs();
    const GLOBALS_CSS_V4 = await this.loadTemplate("globals-v4.css.tpl");

    const cssRelPath = detection.globalCssFile ?? "app/globals.css";
    const fullCssPath = path.join(context.rootPath, cssRelPath);

    if (!(await fs.pathExists(fullCssPath))) {
      await this.writeFile(context, cssRelPath, GLOBALS_CSS_V4);
      return;
    }

    const existingContent = await fs.readFile(fullCssPath, "utf-8");
    let newContent = existingContent;
    let modified = false;

    if (!newContent.includes('@import "tailwindcss"')) {
      newContent = `@import "tailwindcss";\n${newContent}`;
      modified = true;
    }
    if (!newContent.includes('@import "tw-animate-css"')) {
      newContent = `@import "tw-animate-css";\n${newContent}`;
      modified = true;
    }

    if (modified && context.mode !== "dry-run") {
      await fs.writeFile(fullCssPath, newContent, "utf-8");
    }
  }
}

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { detectTailwind } from "../../detectors/features/tailwind-detector";
import { installDependencies } from "../../installers/dependency-installer";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { getFs } from "../../utils/fs";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";

type TailwindDetection = Awaited<ReturnType<typeof detectTailwind>>;

// Dependencies for Tailwind v3 (requires config file + autoprefixer)
export const TAILWIND_V3_DEPENDENCIES = [
  { name: "tailwindcss", version: "3", dev: true },
  { name: "postcss", version: "latest", dev: true },
  { name: "autoprefixer", version: "latest", dev: true },
  { name: "tailwindcss-animate", version: "latest" },
];

/**
 * Tailwind v3 strategy — config file approach.
 */
export class TailwindV3Strategy {
  async install(
    context: ProjectContext,
    reporter: StepReporter,
    detection: TailwindDetection,
  ): Promise<void> {
    await installDependencies(TAILWIND_V3_DEPENDENCIES, context, reporter);

    reporter.note("Creating Tailwind configuration...");
    await this.runTailwindInit(context, reporter);

    reporter.note("Configuring global styles...");
    await this.addV3Directives(context, detection);
  }

  async repair(
    context: ProjectContext,
    reporter: StepReporter,
    detection: TailwindDetection,
  ): Promise<string[]> {
    const messages: string[] = [];
    const fs = await getFs();

    await installDependencies(TAILWIND_V3_DEPENDENCIES, context, reporter);

    // Check config file exists
    const configPath = path.join(context.rootPath, "tailwind.config.js");
    if (!(await fs.pathExists(configPath))) {
      reporter.note("Creating missing Tailwind configuration...");
      await this.runTailwindInit(context, reporter);
      messages.push("Created tailwind.config.js");
    }

    // Verify directives present in globals.css
    if (detection.globalCssFile) {
      const cssPath = path.join(context.rootPath, detection.globalCssFile);
      if (await fs.pathExists(cssPath)) {
        const content = await fs.readFile(cssPath, "utf-8");
        if (!content.includes("@tailwind base;")) {
          messages.push("globals.css missing @tailwind directives");
          await this.addV3Directives(context, detection);
        } else {
          messages.push("globals.css directives verified");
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

  private async runTailwindInit(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    if (context.mode === "dry-run") return;

    try {
      const pm = new PackageManagerService();
      await pm.execute(["tailwindcss", "init", "-p"], {
        cwd: context.rootPath,
        packageManager: context.packageManager.name,
        // tailwindcss was just installed as a devDependency above — run the
        // local binary instead of a dlx/npx registry fetch.
        local: true,
      });
    } catch {
      reporter.warn(
        "Could not run tailwindcss init. Config files may need manual creation.",
      );
    }
  }

  private async addV3Directives(
    context: ProjectContext,
    detection: TailwindDetection,
  ): Promise<void> {
    const fs = await getFs();
    const cssRelPath = detection.globalCssFile ?? "app/globals.css";
    const cssPath = path.join(context.rootPath, cssRelPath);

    if (!(await fs.pathExists(cssPath))) return;

    const existingContent = await fs.readFile(cssPath, "utf-8");
    const directives = [
      "@tailwind base;",
      "@tailwind components;",
      "@tailwind utilities;",
    ];
    let newContent = existingContent;

    for (const directive of directives) {
      if (!newContent.includes(directive)) {
        newContent = `${directive}\n${newContent}`;
      }
    }

    if (newContent !== existingContent && context.mode !== "dry-run") {
      await fs.writeFile(cssPath, newContent, "utf-8");
    }
  }
}

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { TailwindDetectionResult } from "../../detectors/features/tailwind-detector";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { GeneratorTask } from "../../core/task/types";
import { installDependencies } from "../../installers/dependency-installer";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { getFs } from "../../utils/fs";

type TailwindTask = GeneratorTask<TailwindDetectionResult>;

// Dependencies for Tailwind v3 (requires config file + autoprefixer)
export const TAILWIND_V3_DEPENDENCIES = [
  { name: "tailwindcss", version: "3", dev: true },
  { name: "postcss", version: "latest", dev: true },
  { name: "autoprefixer", version: "latest", dev: true },
  { name: "tailwindcss-animate", version: "latest" },
];

/**
 * Tailwind v3 strategy — config-file approach.
 *
 * Exposes an ordered GeneratorTask list that unifies the former install and
 * repair paths: the config task runs only when tailwind.config is missing, and
 * the directives task self-heals globals.css in place. Each task reports what it
 * did via TaskResult.messages for the generator's repaired/verified note.
 */
export class TailwindV3Strategy {
  buildTasks(detection: TailwindDetectionResult): TailwindTask[] {
    const tasks: TailwindTask[] = [this.installDepsTask()];

    // `tailwindcss init` runs only when no config file is present — matches the
    // old install (always, on a fresh project) and repair (create-if-missing).
    if (!detection.configFile) tasks.push(this.configTask());

    tasks.push(this.directivesTask());
    return tasks;
  }

  private installDepsTask(): TailwindTask {
    return {
      name: "install-deps",
      guard: () => "run",
      async apply(_detection, { ctx, reporter }) {
        await installDependencies(TAILWIND_V3_DEPENDENCIES, ctx, reporter);
        return { status: "applied", messages: [] };
      },
    };
  }

  private configTask(): TailwindTask {
    return {
      name: "config-file",
      guard: () => "run",
      async apply(_detection, { ctx, reporter }) {
        reporter.note("Creating Tailwind configuration...");
        await runTailwindInit(ctx, reporter);
        return { status: "applied", messages: ["Created tailwind.config.js"] };
      },
    };
  }

  private directivesTask(): TailwindTask {
    return {
      name: "css-directives",
      guard: () => "run",
      async apply(detection, { ctx, reporter }) {
        reporter.note("Configuring global styles...");
        return addV3Directives(ctx, detection);
      },
    };
  }
}

/** Run `tailwindcss init -p` from the project-local binary (no-op in dry-run). */
async function runTailwindInit(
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

/**
 * Ensure globals.css carries the @tailwind directives. Unlike v4, this does NOT
 * create the file when absent (it prepends only to an existing stylesheet).
 * Returns the repair messages the generator uses for its verified/repaired note.
 */
async function addV3Directives(
  context: ProjectContext,
  detection: TailwindDetectionResult,
): Promise<{ status: "applied" | "verified"; messages: string[] }> {
  const fs = await getFs();
  const cssRelPath = detection.globalCssFile ?? "app/globals.css";
  const cssPath = path.join(context.rootPath, cssRelPath);

  if (!(await fs.pathExists(cssPath))) {
    return { status: "verified", messages: [] };
  }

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

  if (newContent !== existingContent) {
    if (context.mode !== "dry-run") {
      await fs.writeFile(cssPath, newContent, "utf-8");
    }
    return {
      status: "applied",
      messages: ["globals.css missing @tailwind directives"],
    };
  }

  return { status: "verified", messages: ["globals.css directives verified"] };
}

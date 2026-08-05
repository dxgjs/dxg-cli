import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { TailwindDetectionResult } from "../../detectors/features/tailwind-detector";
import type { GeneratorTask } from "../../core/task/types";
import { installDependencies } from "../../installers/dependency-installer";
import { getFs } from "../../utils/fs";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";
import { TemplateEngine } from "../../core/templates/template-engine";

type TailwindTask = GeneratorTask<TailwindDetectionResult>;

// Dependencies for Tailwind v4 (CSS-first, no config file needed)
export const TAILWIND_V4_DEPENDENCIES = [
  { name: "tailwindcss", version: "latest", dev: true },
  { name: "@tailwindcss/postcss", version: "latest", dev: true },
  { name: "tw-animate-css", version: "latest" },
];

/**
 * Tailwind v4 strategy — CSS-first approach (no tailwind.config.js).
 *
 * Exposes an ordered GeneratorTask list that unifies the former install and
 * repair paths: guards/inclusion drive the difference (postcss is created only
 * when missing; the CSS import task self-heals in place). Each task reports what
 * it did via TaskResult.messages, which the generator turns into the
 * repaired/verified note.
 */
export class TailwindV4Strategy {
  buildTasks(detection: TailwindDetectionResult): TailwindTask[] {
    const tasks: TailwindTask[] = [this.installDepsTask()];

    // PostCSS config is created only when absent — matches the old install
    // (`if (!hasPostCSS)`) and repair (create-if-missing) behavior.
    if (!detection.hasPostCSS) tasks.push(this.postcssTask());

    tasks.push(this.cssImportsTask());
    return tasks;
  }

  private installDepsTask(): TailwindTask {
    return {
      name: "install-deps",
      guard: () => "run",
      async apply(_detection, { ctx, reporter }) {
        await installDependencies(TAILWIND_V4_DEPENDENCIES, ctx, reporter);
        return { status: "applied", messages: [] };
      },
    };
  }

  private postcssTask(): TailwindTask {
    const loadTemplate = this.loadTemplate.bind(this);
    return {
      name: "postcss-config",
      guard: () => "run",
      async apply(_detection, { ctx, reporter }) {
        reporter.note("Creating PostCSS configuration...");
        const content = await loadTemplate("postcss-v4.js.tpl");
        await writeFile(ctx, "postcss.config.mjs", content);
        return { status: "applied", messages: ["Created postcss.config.mjs"] };
      },
    };
  }

  private cssImportsTask(): TailwindTask {
    const loadTemplate = this.loadTemplate.bind(this);
    return {
      name: "css-imports",
      guard: () => "run",
      async apply(detection, { ctx, reporter }) {
        reporter.note("Configuring global styles...");
        return addV4Imports(ctx, detection, loadTemplate);
      },
    };
  }

  private async loadTemplate(name: string): Promise<string> {
    const engine = new TemplateEngine();
    return engine.loadTemplate(`tailwind/${name}`);
  }
}

/** Write a project-relative file through the tracked-write primitive. */
async function writeFile(
  context: ProjectContext,
  relativePath: string,
  content: string,
): Promise<void> {
  const fullPath = path.join(context.rootPath, relativePath);
  await writeTrackedFile(context, fullPath, content);
}

/**
 * Ensure globals.css imports tailwindcss + tw-animate-css. Creates the file from
 * the template when absent, otherwise prepends any missing imports in place.
 * Returns the repair messages the generator uses for its verified/repaired note.
 */
async function addV4Imports(
  context: ProjectContext,
  detection: TailwindDetectionResult,
  loadTemplate: (name: string) => Promise<string>,
): Promise<{ status: "applied" | "verified"; messages: string[] }> {
  const fs = await getFs();
  const cssRelPath = detection.globalCssFile ?? "app/globals.css";
  const fullCssPath = path.join(context.rootPath, cssRelPath);

  if (!(await fs.pathExists(fullCssPath))) {
    const template = await loadTemplate("globals-v4.css.tpl");
    await writeFile(context, cssRelPath, template);
    return { status: "applied", messages: [] };
  }

  const existingContent = await fs.readFile(fullCssPath, "utf-8");
  let newContent = existingContent;

  if (!newContent.includes('@import "tailwindcss"')) {
    newContent = `@import "tailwindcss";\n${newContent}`;
  }
  if (!newContent.includes('@import "tw-animate-css"')) {
    newContent = `@import "tw-animate-css";\n${newContent}`;
  }

  if (newContent !== existingContent) {
    if (context.mode !== "dry-run") {
      await fs.writeFile(fullCssPath, newContent, "utf-8");
    }
    return {
      status: "applied",
      messages: ["globals.css missing @import tailwindcss"],
    };
  }

  return { status: "verified", messages: ["globals.css imports verified"] };
}

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type { TailwindDetectionResult } from "../../detectors/features/tailwind-detector";
import type { GeneratorTask } from "../../core/task/types";
import { installDependencies } from "../../installers/dependency-installer";
import { getFs } from "../../utils/fs";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";
import { TemplateEngine } from "../../core/templates/template-engine";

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
 * repair paths: config/postcss tasks run only when their file is missing, and
 * the directives task self-heals globals.css in place (creating it from the
 * template when absent). All file content comes from templates/tailwind — no
 * shelling out to `tailwindcss init`, for the same determinism reasons as
 * TailwindV4Strategy. Each task reports what it did via TaskResult.messages
 * for the generator's repaired/verified note.
 */
export class TailwindV3Strategy {
  buildTasks(detection: TailwindDetectionResult): TailwindTask[] {
    const tasks: TailwindTask[] = [this.installDepsTask()];

    // Config/PostCSS tasks run only when the respective file is missing —
    // matches the old install (always, on a fresh project) and repair
    // (create-if-missing) behavior, and mirrors TailwindV4Strategy.
    if (!detection.configFile) tasks.push(this.configTask());
    if (!detection.hasPostCSS) tasks.push(this.postcssTask());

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
    const loadTemplate = this.loadTemplate.bind(this);
    return {
      name: "config-file",
      guard: () => "run",
      async apply(_detection, { ctx }) {
        const content = await loadTemplate("tailwind-v3.config.js.tpl");
        await writeFile(ctx, "tailwind.config.js", content);
        return { status: "applied", messages: ["Created tailwind.config.js"] };
      },
    };
  }

  private postcssTask(): TailwindTask {
    const loadTemplate = this.loadTemplate.bind(this);
    return {
      name: "postcss-config",
      guard: () => "run",
      async apply(_detection, { ctx }) {
        // The template is written in ESM (`export default`) — .mjs makes
        // that valid regardless of the project's package.json "type"
        // field, same reasoning as TailwindV4Strategy's postcss config.
        const content = await loadTemplate("postcss-v3.js.tpl");
        await writeFile(ctx, "postcss.config.mjs", content);
        return { status: "applied", messages: ["Created postcss.config.mjs"] };
      },
    };
  }

  private directivesTask(): TailwindTask {
    const loadTemplate = this.loadTemplate.bind(this);
    return {
      name: "css-directives",
      guard: () => "run",
      async apply(detection, { ctx }) {
        return addV3Directives(ctx, detection, loadTemplate);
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
 * Ensure globals.css carries the @tailwind directives. Creates the file from
 * the template when absent (mirrors TailwindV4Strategy's addV4Imports),
 * otherwise prepends any missing directives to the existing stylesheet.
 * Returns the repair messages the generator uses for its verified/repaired note.
 */
async function addV3Directives(
  context: ProjectContext,
  detection: TailwindDetectionResult,
  loadTemplate: (name: string) => Promise<string>,
): Promise<{ status: "applied" | "verified"; messages: string[] }> {
  const fs = await getFs();
  const cssRelPath = detection.globalCssFile ?? "app/globals.css";
  const cssPath = path.join(context.rootPath, cssRelPath);
  const template = await loadTemplate("globals-v3.css.tpl");

  if (!(await fs.pathExists(cssPath))) {
    await writeFile(context, cssRelPath, template);
    return { status: "applied", messages: [] };
  }

  // Each non-blank template line is one @tailwind directive — reuse them
  // as-is instead of duplicating the literal strings here, so the template
  // stays the single source of truth for what "configured" means.
  const directives = template
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const existingContent = await fs.readFile(cssPath, "utf-8");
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

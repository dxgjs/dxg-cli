// shadcn/ui GeneratorTask factories.
//
// The UI generator (init) and the CLI's --components path both drive their work
// through `runTasks`, so shadcn/ui joins the same detect → guard → apply → one
// TaskResult ecosystem as auth, database, and tailwind. Detection is injected
// once by the caller and passed to every guard.

import type { ProjectContext } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import type { ShadcnDetectionResult } from "../../detectors/features/shadcn-detector";
import type { GeneratorTask } from "../../core/task/types";
import { installShadcnComponents } from "./shadcn-components";

type ShadcnTask = GeneratorTask<ShadcnDetectionResult>;

/**
 * Initialize (or, under --force, regenerate) shadcn/ui.
 *
 * Guard: an initialized project without --force is already satisfied — the
 * runner records the visible self-heal skip and never calls apply. With --force,
 * or on a fresh project, apply runs the shadcn init CLI (dry-run records the
 * would-do op instead). The branch-specific notes are emitted by the generator
 * before the task runs, so apply only performs the operation.
 */
export const initShadcnTask: ShadcnTask = {
  name: "init-shadcn",
  guard(detection, { ctx }) {
    return detection.initialized && !ctx.force
      ? { satisfied: "shadcn/ui already exists" }
      : "run";
  },
  async apply(detection, { ctx }) {
    // Guard only lets us here when the project is fresh, or it is already
    // initialized AND --force was passed (a regenerate).
    if (detection.initialized) {
      if (ctx.mode === "dry-run") {
        recordOperation(ctx, {
          type: "regenerate",
          description: "Would regenerate shadcn/ui configuration",
        });
        return { status: "skipped-dry-run", messages: [] };
      }

      // `-f`/`--force` is shadcn/ui's own flag to overwrite an existing
      // components.json instead of prompting/aborting on one.
      await runShadcnInit(ctx, ["shadcn@latest", "init", "-d", "-f"], {
        type: "regenerate",
        description: "shadcn/ui configuration regenerated",
      });
      return { status: "applied", messages: [] };
    }

    if (ctx.mode === "dry-run") {
      recordOperation(ctx, {
        type: "create",
        description: "Would run: shadcn@latest init -d",
      });
      return { status: "skipped-dry-run", messages: [] };
    }

    await runShadcnInit(ctx, ["shadcn@latest", "init", "-d"], {
      type: "create",
      description: "shadcn/ui initialized",
    });
    return { status: "applied", messages: [] };
  },
};

/**
 * Add specific shadcn/ui components. Thin task over `installShadcnComponents`,
 * which owns its own pre-filtering (existing vs missing), dry-run reporting, and
 * the "not initialized" warning — so the guard always runs.
 */
export function addComponentsTask(components: string[]): ShadcnTask {
  return {
    name: "add-components",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      await installShadcnComponents(components, ctx, reporter);
      return { status: "applied", messages: [] };
    },
  };
}

/** Run a shadcn init invocation, recording success or an error operation. */
async function runShadcnInit(
  context: ProjectContext,
  args: string[],
  successOperation: { type: "create" | "regenerate"; description: string },
): Promise<void> {
  try {
    const pm = new PackageManagerService();
    await pm.execute(args, {
      cwd: context.rootPath,
      packageManager: context.packageManager.name,
    });

    recordOperation(context, successOperation);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    recordOperation(context, {
      type: "error",
      description: `Failed to initialize shadcn/ui: ${message}`,
      error: error instanceof Error ? error : new Error(message),
    });

    // Re-throw unchanged rather than wrapping again: the pipeline runner already
    // prefixes this with "Pipeline step X failed: " (see core/pipeline/runner.ts)
    // and error.message already describes the underlying command failure (see
    // PackageManagerService.wrapExecError) — a third "Failed to..." layer just
    // makes the final message harder to read.
    throw error instanceof Error ? error : new Error(message);
  }
}

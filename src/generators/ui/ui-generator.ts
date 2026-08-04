// shadcn/ui generator
// Initializes shadcn/ui in Next.js projects
// Aligned with detect → verify/repair → fresh install doctrine

import type { ProjectContext } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { detectShadcn } from "../../detectors/features/shadcn-detector";
import type { StepReporter } from "../../core/pipeline/reporter";

export class UiGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    reporter.note("Checking existing shadcn/ui installation...");

    const detection = await detectShadcn(context);

    if (detection.initialized) {
      reporter.note("shadcn/ui detected.");

      // Unlike BetterAuthGenerator/DatabaseGenerator/TailwindGenerator,
      // this used to always return here regardless of --force, making
      // `dxg add ui --force` a silent no-op on a project that already had
      // shadcn/ui initialized. See the CLI UX audit (C2) for the reasoning.
      if (!context.force) {
        recordOperation(context, {
          type: "skip",
          description: "shadcn/ui already exists",
        });
        return;
      }

      reporter.note("Regenerating shadcn/ui configuration...");

      if (context.mode === "dry-run") {
        recordOperation(context, {
          type: "regenerate",
          description: "Would regenerate shadcn/ui configuration",
        });
        return;
      }

      // `-f`/`--force` is shadcn/ui's own flag to overwrite an existing
      // components.json instead of prompting/aborting on one.
      await this.runShadcnInit(context, ["shadcn@latest", "init", "-d", "-f"], {
        type: "regenerate",
        description: "shadcn/ui configuration regenerated",
      });
      return;
    }

    reporter.note("No shadcn/ui installation detected.");
    reporter.note("Initializing shadcn/ui...");

    if (context.mode === "dry-run") {
      recordOperation(context, {
        type: "create",
        description: "Would run: shadcn@latest init -d",
      });
      return;
    }

    await this.runShadcnInit(context, ["shadcn@latest", "init", "-d"], {
      type: "create",
      description: "shadcn/ui initialized",
    });
  }

  private async runShadcnInit(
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

      // Re-throw unchanged rather than wrapping again: the pipeline
      // runner already prefixes this with "Pipeline step X failed: "
      // (see core/pipeline/runner.ts), and error.message already
      // describes the underlying command failure (see
      // PackageManagerService.wrapExecError) — adding a third "Failed
      // to..." layer on top just makes the final message harder to read.
      throw error instanceof Error ? error : new Error(message);
    }
  }
}

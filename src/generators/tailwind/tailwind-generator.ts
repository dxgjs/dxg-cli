// Tailwind CSS generator — Orchestrator
// Delegates V3/V4-specific logic to strategy classes, each of which exposes an
// ordered GeneratorTask list (install and repair unified behind guards). This
// file owns detection, dispatch, the version-mismatch skip, and the final
// repaired/verified/regenerated note.
import type { ProjectContext, PipelineOperation } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { detectTailwind } from "../../detectors/features/tailwind-detector";
import type { TailwindGeneratorOptions } from "./types";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { TaskResult } from "../../core/task/types";
import { runTasks } from "../../core/task/run-tasks";
import type { Result } from "../../core/result";
import { TailwindV3Strategy } from "./tailwind-v3-strategy";
import { TailwindV4Strategy } from "./tailwind-v4-strategy";

export class TailwindGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
    options: TailwindGeneratorOptions = {},
  ): Promise<Result> {
    // Initialize result object
    const result: Result = {
      operations: [],
      diagnostics: [],
      warnings: [],
      nextSteps: [],
      errors: [],
      dryRun: context.mode === "dry-run"
    };

    try {
      const config = context.config.generators?.tailwind;
      const requestedVersion = options.version ?? config?.version ?? "v4";

      // Add diagnostic for checking installation
      result.diagnostics.push({
        type: "info",
        message: "Checking existing Tailwind CSS installation..."
      });
      reporter.note("Checking existing Tailwind CSS installation...");

      const detection = await detectTailwind(context);

      if (!detection.configured) {
        // Add diagnostics for no installation detected
        result.diagnostics.push({
          type: "info",
          message: "No Tailwind CSS installation detected."
        });
        reporter.note("No Tailwind CSS installation detected.");

        // Add diagnostic for installation
        result.diagnostics.push({
          type: "info",
          message: `Installing Tailwind CSS ${requestedVersion}...`
        });
        reporter.note(`Installing Tailwind CSS ${requestedVersion}...`);

        const strategy = this.getStrategy(requestedVersion);
        await runTasks(strategy.buildTasks(detection), detection, {
          ctx: context,
          reporter,
        });

        // Store result in context for backward compatibility with command
        context._commandResult = result;
        return result;
      }

      const detectedVersion = detection.version as string;
      // Add diagnostic for detected version
      result.diagnostics.push({
        type: "info",
        message: `Tailwind CSS ${detectedVersion} detected.`
      });
      reporter.note(`Tailwind CSS ${detectedVersion} detected.`);

      // A version mismatch (e.g. requesting V4 on a V3 project) is never an
      // in-place migration — record the informational skip, warn, then fall
      // through to repair whatever IS installed. A mismatch always repairs, even
      // under --force (the old flow returned before its force branch).
      const mismatch = detectedVersion !== requestedVersion;
      if (mismatch) {
        const direction =
          requestedVersion === "v3" ? "downgrade" : "migration from V3";

        // Record operation for skip
        const skipOperation: PipelineOperation = {
          type: "skip",
          description: `Skipped Tailwind CSS ${requestedVersion} (${direction} is not supported)`,
        };
        recordOperation(context, skipOperation);
        result.operations.push({
          id: `skip-${Date.now()}-${Math.random()}`,
          status: 'skipped',
          message: skipOperation.description,
          stepName: "install-tailwind"
        });

        // Add warning for skip
        result.warnings.push({
          message: `${requestedVersion.toUpperCase()} installation skipped (${direction} is not supported).`
        });
        reporter.warn(
          `${requestedVersion.toUpperCase()} installation skipped (${direction} is not supported).`,
        );

        // Store result in context for backward compatibility with command
        context._commandResult = result;
        return result;
      }

      const strategy = this.getStrategy(detectedVersion);
      const results = await runTasks(strategy.buildTasks(detection), detection, {
        ctx: context,
        reporter,
      });

      this.noteOutcome(
        reporter,
        detectedVersion,
        results,
        context.force && !mismatch,
        result  // Pass result to noteOutcome to populate it
      );

      // Store result in context for backward compatibility with command
      context._commandResult = result;
      return result;
    } catch (error) {
      // Add the error to the result
      result.errors.push(error as Error);
      // Store result in context for backward compatibility with command
      context._commandResult = result;
      // Re-throw so that the command's error handling works
      throw error;
    }
  }

  /**
   * The closing note distinguishes a --force regenerate from a plain repair,
   * and (for repair) whether any task reported work vs a clean verification.
   */
  private noteOutcome(
    reporter: StepReporter,
    version: string,
    results: TaskResult[],
    regenerated: boolean,
    result: Result,  // Add result parameter
  ): void {
    if (regenerated) {
      // Add diagnostic for regenerated
      result.diagnostics.push({
        type: "info",
        message: `Tailwind CSS ${version} configuration regenerated`
      });
      reporter.note(`Tailwind CSS ${version} configuration regenerated`);
      return;
    }

    const messages = results.flatMap((r) => r.messages);
    result.diagnostics.push({
      type: "info",
      message: messages.length > 0
        ? `Tailwind CSS ${version} configuration repaired`
        : `Tailwind CSS ${version} configuration verified`
    });
    reporter.note(
      messages.length > 0
        ? `Tailwind CSS ${version} configuration repaired`
        : `Tailwind CSS ${version} configuration verified`,
    );
  }

  private getStrategy(version: "v3" | "v4") {
    switch (version) {
      case "v3":
        return new TailwindV3Strategy();
      case "v4":
        return new TailwindV4Strategy();
      default:
        throw new Error(`Unsupported Tailwind version: ${version}`);
    }
  }
}

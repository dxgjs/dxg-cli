// Tailwind CSS generator — Orchestrator
// Delegates V3/V4-specific logic to strategy classes, each of which exposes an
// ordered GeneratorTask list (install and repair unified behind guards). This
// file owns detection, dispatch, the version-mismatch skip, and the final
// repaired/verified/regenerated note.
import type { ProjectContext } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { detectTailwind } from "../../detectors/features/tailwind-detector";
import type { TailwindGeneratorOptions } from "./types";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { TaskResult } from "../../core/task/types";
import { runTasks } from "../../core/task/run-tasks";
import { TailwindV3Strategy } from "./tailwind-v3-strategy";
import { TailwindV4Strategy } from "./tailwind-v4-strategy";

export class TailwindGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
    options: TailwindGeneratorOptions = {},
  ): Promise<void> {
    const config = context.config.generators?.tailwind;
    const requestedVersion = options.version ?? config?.version ?? "v4";

    reporter.note("Checking existing Tailwind CSS installation...");

    const detection = await detectTailwind(context);

    if (!detection.configured) {
      reporter.note("No Tailwind CSS installation detected.");
      reporter.note(`Installing Tailwind CSS ${requestedVersion}...`);

      const strategy = this.getStrategy(requestedVersion);
      await runTasks(strategy.buildTasks(detection), detection, {
        ctx: context,
        reporter,
      });
      return;
    }

    const detectedVersion = detection.version as string;
    reporter.note(`Tailwind CSS ${detectedVersion} detected.`);

    // A version mismatch (e.g. requesting V4 on a V3 project) is never an
    // in-place migration — record the informational skip, warn, then fall
    // through to repair whatever IS installed. A mismatch always repairs, even
    // under --force (the old flow returned before its force branch).
    const mismatch = detectedVersion !== requestedVersion;
    if (mismatch) {
      const direction =
        requestedVersion === "v3" ? "downgrade" : "migration from V3";

      recordOperation(context, {
        type: "skip",
        description: `Skipped Tailwind CSS ${requestedVersion} (${direction} is not supported)`,
      });
      reporter.warn(
        `${requestedVersion.toUpperCase()} installation skipped (${direction} is not supported).`,
      );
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
    );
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
  ): void {
    if (regenerated) {
      reporter.note(`Tailwind CSS ${version} configuration regenerated`);
      return;
    }

    const messages = results.flatMap((r) => r.messages);
    reporter.note(
      messages.length > 0
        ? `Tailwind CSS ${version} configuration repaired`
        : `Tailwind CSS ${version} configuration verified`,
    );
  }

  private getStrategy(
    version: string,
  ): TailwindV3Strategy | TailwindV4Strategy {
    return version === "v3"
      ? new TailwindV3Strategy()
      : new TailwindV4Strategy();
  }
}

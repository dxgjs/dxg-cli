// Tailwind CSS generator — Orchestrator
// Delegates V3/V4-specific logic to strategy classes. The strategies were
// extracted to `tailwind-v3-strategy.ts` and `tailwind-v4-strategy.ts` to
// keep this file focused on detection + dispatch.
import type { ProjectContext } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { detectTailwind } from "../../detectors/features/tailwind-detector";
import type { TailwindGeneratorOptions } from "./types";
import type { StepReporter } from "../../core/pipeline/reporter";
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

    reporter.note("Checking existing Tailwind installation...");

    const detection = await detectTailwind(context);

    if (detection.configured) {
      const detectedVersion = detection.version as string;

      reporter.note(`Tailwind CSS ${detectedVersion} detected.`);

      if (detectedVersion !== requestedVersion) {
        const direction =
          requestedVersion === "v3" ? "downgrade" : "migration from V3";

        recordOperation(context, {
          type: "skip",
          description: `Skipped Tailwind CSS ${requestedVersion} (${direction} is not supported)`,
        });

        reporter.warn(
          `${requestedVersion.toUpperCase()} installation skipped (${direction} is not supported).`,
        );

        const strategy = this.getStrategy(detectedVersion);
        const repairMessages = await strategy.repair(
          context,
          reporter,
          detection,
        );

        reporter.note(
          repairMessages.length > 0
            ? `Tailwind CSS ${detectedVersion} configuration repaired`
            : `Tailwind CSS ${detectedVersion} configuration verified`,
        );

        return;
      }

      if (context.force) {
        const strategy = this.getStrategy(detectedVersion);
        await strategy.install(context, reporter, detection);
        reporter.note(
          `Tailwind CSS ${detectedVersion} configuration regenerated`,
        );
        return;
      }

      const strategy = this.getStrategy(detectedVersion);
      const repairMessages = await strategy.repair(
        context,
        reporter,
        detection,
      );

      reporter.note(
        repairMessages.length > 0
          ? `Tailwind CSS ${detectedVersion} configuration repaired`
          : `Tailwind CSS ${detectedVersion} configuration verified`,
      );

      return;
    }

    reporter.note("No Tailwind CSS installation detected.");
    reporter.note(`Installing Tailwind CSS ${requestedVersion}...`);

    const strategy = this.getStrategy(requestedVersion);
    await strategy.install(context, reporter, detection);
  }

  private getStrategy(
    version: string,
  ): TailwindV3Strategy | TailwindV4Strategy {
    return version === "v3"
      ? new TailwindV3Strategy()
      : new TailwindV4Strategy();
  }
}

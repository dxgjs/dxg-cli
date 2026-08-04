// UI (shadcn/ui) step factory
// Provides a standalone setup function and a PipelineStep factory
// for both direct commands and dependency resolution

import type { ProjectContext } from "../../context/types";
import type { ProjectAnalysis } from "../../analyzer/types";
import type { PipelineStep } from "../../pipeline/types";
import type { StepReporter } from "../../pipeline/reporter";

export interface UIStepOptions {
  asDependency?: boolean;
  analysis?: ProjectAnalysis;
}

/**
 * Standalone shadcn/ui initialization function.
 * Dynamically imports the generator and runs it.
 */
export async function runUISetup(
  ctx: ProjectContext,
  reporter: StepReporter,
): Promise<void> {
  const { UiGenerator } = await import("../../../generators/ui/ui-generator");
  const gen = new UiGenerator();
  await gen.generate(ctx, reporter);
}

/**
 * Creates a PipelineStep for shadcn/ui initialization.
 *
 * When used as a dependency (asDependency: true), the step uses
 * `required`/`skipIf` based on the analysis snapshot. For direct
 * commands, the step always executes.
 */
export function makeUIStep(options: UIStepOptions = {}): PipelineStep {
  const execute = (ctx: ProjectContext, reporter: StepReporter) =>
    runUISetup(ctx, reporter);

  if (options.asDependency) {
    const analysis = options.analysis!;
    return {
      name: "resolve-shadcn",
      description: "Initialize shadcn/ui",
      required: (ctx) => !analysis.ui.initialized && ctx.force,
      skipIf: () => analysis.ui.initialized,
      execute,
    };
  }

  return {
    name: "install-ui",
    description: "Initialize shadcn/ui",
    execute,
  };
}

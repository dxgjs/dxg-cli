// Tailwind step factory
// Provides a standalone setup function and a PipelineStep factory
// for both direct commands and dependency resolution

import type { ProjectContext } from "../../context/types";
import type { ProjectAnalysis } from "../../analyzer/types";
import type { PipelineStep } from "../../pipeline/types";
import type { StepReporter } from "../../pipeline/reporter";

export interface TailwindStepOptions {
  asDependency?: boolean;
  analysis?: ProjectAnalysis;
  resolveVersion?: (ctx: ProjectContext) => "v3" | "v4";
}

const defaultResolveVersion = (ctx: ProjectContext): "v3" | "v4" => {
  return ctx.config.generators?.tailwind?.version ?? "v4";
};

/**
 * Standalone Tailwind CSS setup function.
 * Dynamically imports the generator and runs it.
 */
export async function runTailwindSetup(
  ctx: ProjectContext,
  reporter: StepReporter,
  resolveVersion: (ctx: ProjectContext) => "v3" | "v4" = defaultResolveVersion,
): Promise<void> {
  const { TailwindGenerator } =
    await import("../../../generators/tailwind/tailwind-generator");
  const gen = new TailwindGenerator();
  const result = await gen.generate(ctx, reporter, { version: resolveVersion(ctx) });
  // Store result in context for backward compatibility with command
  ctx._commandResult = result;
}

/**
 * Creates a PipelineStep for Tailwind CSS setup.
 *
 * When used as a dependency (asDependency: true), the step uses
 * `required`/`skipIf` based on the analysis snapshot. For direct
 * commands, the step always executes.
 */
export function makeTailwindStep(
  options: TailwindStepOptions = {},
): PipelineStep {
  const resolveVersion = options.resolveVersion ?? defaultResolveVersion;
  const execute = (ctx: ProjectContext, reporter: StepReporter) =>
    runTailwindSetup(ctx, reporter, resolveVersion);

  if (options.asDependency) {
    const analysis = options.analysis!;
    return {
      name: "resolve-tailwind",
      description: "Set up Tailwind CSS",
      required: (ctx) => !analysis.tailwind.configured && ctx.force,
      skipIf: () => analysis.tailwind.configured,
      execute,
    };
  }

  return {
    name: "install-tailwind",
    description: "Install and configure Tailwind CSS",
    execute,
  };
}

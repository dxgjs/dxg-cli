// Database step factory
// Provides a standalone setup function and a PipelineStep factory
// for both direct commands and dependency resolution

import type { ProjectContext } from "../../context/types";
import type { ProjectAnalysis } from "../../analyzer/types";
import type { PipelineStep } from "../../pipeline/types";
import type { StepReporter } from "../../pipeline/reporter";
import type { DatabaseGeneratorOptions } from "../../../generators/database/types";

export interface DatabaseStepOptions {
  asDependency?: boolean;
  analysis?: ProjectAnalysis;
  resolveConfig?: (ctx: ProjectContext) => DatabaseGeneratorOptions;
}

const defaultResolveConfig = (
  ctx: ProjectContext,
): DatabaseGeneratorOptions => {
  const config = ctx.config.generators?.database;
  return {
    orm: config?.orm ?? "prisma",
    provider: config?.provider ?? "postgresql",
    seed: config?.seed ?? false,
  };
};

/**
 * Standalone database setup function.
 * Dynamically imports the generator and runs it with the resolved config.
 */
export async function runDatabaseSetup(
  ctx: ProjectContext,
  reporter: StepReporter,
  resolveConfig: (
    ctx: ProjectContext,
  ) => DatabaseGeneratorOptions = defaultResolveConfig,
): Promise<void> {
  const { DatabaseGenerator } =
    await import("../../../generators/database/database-generator");
  const gen = new DatabaseGenerator();
  await gen.generate(ctx, reporter, resolveConfig(ctx));
}

/**
 * Creates a PipelineStep for database setup.
 *
 * When used as a dependency (asDependency: true), the step uses
 * `required`/`skipIf` based on the analysis snapshot. For direct
 * commands, the step always executes.
 */
export function makeDatabaseStep(
  options: DatabaseStepOptions = {},
): PipelineStep {
  const resolveConfig = options.resolveConfig ?? defaultResolveConfig;
  const execute = (ctx: ProjectContext, reporter: StepReporter) =>
    runDatabaseSetup(ctx, reporter, resolveConfig);

  if (options.asDependency) {
    const analysis = options.analysis!;
    return {
      name: "resolve-database",
      description: "Set up database ORM",
      required: (ctx) => !analysis.database.configured && ctx.force,
      skipIf: () => analysis.database.configured,
      execute,
    };
  }

  return {
    name: "install-database",
    description: "Install and configure database ORM",
    execute,
  };
}

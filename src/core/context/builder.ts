// Context builder - constructs the project context from detection results

import path from "node:path";
import type { ProjectContext, PipelineOperation } from "./types";
import type { ValidatedDxgConfig } from "../../config/schema";

export interface ContextBuilderOptions {
  rootPath?: string;
  config: ValidatedDxgConfig;
  mode?: "live" | "dry-run";
  force?: boolean;
  silent?: boolean;
  verbose?: boolean;
  yes?: boolean;
  noInteractive?: boolean;
}

/**
 * Creates a base project context.
 * Framework, language, and package manager are populated
 * by detectors in subsequent pipeline steps.
 */
export function createBaseContext(
  options: ContextBuilderOptions,
): ProjectContext {
  const rootPath = options.rootPath ?? process.cwd();

  return {
    rootPath: path.resolve(rootPath),
    config: options.config,
    framework: null,
    language: "typescript",
    packageManager: {
      name: "npm",
    },
    dependencies: {},
    devDependencies: {},
    mode: options.mode ?? "live",
    force: options.force ?? false,
    silent: options.silent ?? false,
    verbose: options.verbose ?? false,
    yes: options.yes ?? false,
    noInteractive: options.noInteractive ?? false,
    operations: [],
  };
}

/**
 * Records an operation in the context for final reporting.
 *
 * Automatically stamps the operation with the pipeline step currently
 * executing (via `context._currentStepName`, maintained by
 * `core/pipeline/runner.ts`), unless the caller already provided an
 * explicit `stepName` — so call sites don't need to know or pass their
 * own step name.
 */
export function recordOperation(
  context: ProjectContext,
  operation: PipelineOperation,
): void {
  context.operations.push({
    stepName: context._currentStepName,
    ...operation,
  });
}

// Pipeline types
// The pipeline orchestrates the sequence of steps for each CLI command

import type { ProjectContext } from "../context/types";
import type { StepReporter } from "./reporter";

/**
 * A single step in the execution pipeline.
 * Each step receives the context and can modify it.
 */
export interface PipelineStep {
  /** Unique identifier for this step */
  name: string;

  /**
   * Execute this step. The reporter is the step's narrative channel —
   * pass it down to any generator this step delegates to instead of
   * calling console.log directly.
   */
  execute(context: ProjectContext, reporter: StepReporter): Promise<void>;

  /** Whether this step should be skipped in dry-run mode */
  skipInDryRun?: boolean;

  /**
   * Condition that must be true for this step to execute.
   * If returns false, the step is skipped (not an error).
   * Runs before skipIf.
   */
  required?: (context: ProjectContext) => boolean | Promise<boolean>;

  /**
   * If returns true, the step is skipped because the dependency
   * is already satisfied. Runs after required.
   */
  skipIf?: (context: ProjectContext) => boolean | Promise<boolean>;

  /**
   * Human-readable description of what this step does. Can be a function
   * when the accurate wording depends on state only known at execution
   * time (e.g. resolved by an earlier step in the same pipeline) —
   * resolved by the runner right before each read, so it always reflects
   * the current context.
   */
  description?: string | ((context: ProjectContext) => string);
}

/**
 * Complete pipeline for a command
 */
export interface Pipeline {
  /** Name of the pipeline (matches the command) */
  name: string;

  /** Ordered list of steps to execute */
  steps: PipelineStep[];
}

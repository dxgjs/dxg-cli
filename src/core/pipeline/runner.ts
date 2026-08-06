// Pipeline runner
// Executes pipeline steps in order with proper error handling and reporting

import type { ProjectContext } from "../context/types";
import { recordOperation } from "../context/builder";
import { isDebugEnabled, terminal, type TerminalSpinner } from "../terminal";
import type { PipelineStep } from "./types";
import { createStepReporter } from "./reporter";
import { CliError, UserCancelledError } from "../errors";

export interface PipelineRunnerOptions {
  /** Whether to show progress spinners. Overrides context.silent if set. */
  silent?: boolean;
}

/**
 * Execute a pipeline against a project context.
 * Handles progress reporting, error collection, dry-run support,
 * and conditional step execution (required / skipIf).
 */
export async function runPipeline(
  pipeline: { name: string; steps: PipelineStep[] },
  context: ProjectContext,
  options: PipelineRunnerOptions = {},
): Promise<ProjectContext> {
  // context.silent is the source of truth (set once from --silent at
  // startup); options.silent remains as an explicit override for callers
  // that need one (e.g. the detection pipeline pre-command).
  const silent = options.silent ?? context.silent;
  // Keep the shared terminal aligned when the pipeline is used through the
  // programmatic API rather than the Commander entry point.
  terminal.configure({
    silent,
    verbose: context.verbose,
    debug: isDebugEnabled(),
  });
  const reporter = createStepReporter({
    verbose: context.verbose,
    silent,
  });

  for (const step of pipeline.steps) {
    context._currentStepName = step.name;

    try {
      await runStep(step, context, reporter, silent);
    } finally {
      context._currentStepName = undefined;
    }
  }

  return context;
}

async function runStep(
  step: PipelineStep,
  context: ProjectContext,
  reporter: ReturnType<typeof createStepReporter>,
  silent: boolean,
): Promise<void> {
  // Resolve once, upfront — descriptions can depend on state only known
  // at execution time (e.g. install-auth's description reflects whether
  // an earlier step in *this same pipeline* decided a database also
  // needs setting up). Every read below uses this same resolved value.
  const description =
    typeof step.description === "function"
      ? step.description(context)
      : (step.description ?? step.name);

  // Check skipIf first — it gives the more specific, user-legible reason
  // ("already configured"). Checking `required` first would swallow this
  // case under the vaguer "(not required)" label, since for the common
  // `required: (ctx) => !configured && ctx.force` pattern, "already
  // configured" and "required === false" overlap — skipIf never got a
  // chance to fire.
  if (step.skipIf) {
    const shouldSkip = await step.skipIf(context);
    if (shouldSkip) {
      recordOperation(context, {
        type: "skip",
        description: `${description} (already configured)`,
      });
      return;
    }
  }

  // Check required condition — if false, this step wasn't asked for and
  // isn't already configured either (that case was just ruled out above),
  // so the accurate reason is that nothing forced it to run.
  if (step.required) {
    const isRequired = await step.required(context);
    if (!isRequired) {
      recordOperation(context, {
        type: "skip",
        description: `${description} (--force not passed)`,
      });
      return;
    }
  }

  // Skip steps marked for dry-run exclusion
  if (context.mode === "dry-run" && step.skipInDryRun) {
    recordOperation(context, {
      type: "skip",
      description: `${step.name} (dry-run)`,
    });
    return;
  }

  // Show progress unless silent mode
  let spinner: TerminalSpinner | null = null;

  if (!silent) {
    spinner = terminal.spinner(description);
  }

  try {
    await step.execute(context, reporter);

    if (spinner) {
      spinner.succeed(description);
    }
  } catch (error) {
    // CliError (including UserCancelledError) is intentional control
    // flow, not a step failure — rethrow unchanged instead of wrapping
    // it in a generic Error. Wrapping it here would turn a clean
    // cancellation or a declined prompt into what looks like a
    // crashed step, and would lose the exitCode the global handler
    // needs to read.
    if (error instanceof CliError) {
      if (spinner) {
        if (error instanceof UserCancelledError) {
          spinner.stop();
        } else {
          spinner.stop();
        }
      }

      if (!(error instanceof UserCancelledError)) {
        recordOperation(context, {
          type: "error",
          description: `Failed: ${step.name} - ${error.message}`,
          error,
        });
      }

      throw error;
    }

    const message = error instanceof Error ? error.message : String(error);

    recordOperation(context, {
      type: "error",
      description: `Failed: ${step.name} - ${message}`,
      error: error instanceof Error ? error : new Error(message),
    });

    if (spinner) {
      spinner.stop();

      // The full message (which for a failed install/exec can be dozens
      // of lines of raw package-manager output) was just printed above
      // by spinner.fail(). Re-embedding it in the error we throw would
      // make the top-level handler in cli/index.ts print the exact same
      // block a second time. Keep the detail reachable via `cause`
      // (surfaced with DXG_DEBUG) instead of repeating it verbatim.
      throw new Error(`Pipeline step "${step.name}" failed`, { cause: error });
    }

    // No spinner was shown (silent mode) — this is the only place the
    // failure will ever be surfaced, so the full message must be kept.
    throw new Error(`Pipeline step "${step.name}" failed: ${message}`, {
      cause: error,
    });
  }
}

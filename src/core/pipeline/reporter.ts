// Step reporter
// The single narrative channel a step (and the generator it delegates to)
// uses to report progress — replaces ad hoc console.log calls scattered
// across generators, which used to run independently of the step's own
// spinner and print regardless of verbosity.
//
// Contract:
// - The spinner text (one line, step-level) is owned exclusively by the
//   pipeline runner. Generators never touch it directly.
// - `note()` is the generator's internal narrative (e.g. "Better Auth
//   detected.", "Regenerating auth client..."). Persisted as an indented
//   line ONLY when --verbose is active; a no-op otherwise, so the default
//   output stays to one spinner line per step.
// - `warn()` is for non-fatal issues the user should see regardless of
//   verbosity (e.g. a fallback being used, a manual step still required).
//
// A generator should never print its own final "✔ done" line — the
// step's spinner.succeed() is the single closing confirmation. Two
// generators reporting success for what looks like one action to the
// user (the step) is exactly the duplicate-checkmark problem this
// replaces.

import { terminal } from "../terminal";

export interface StepReporter {
  /** Indented status line, shown only when --verbose is active. */
  note(message: string): void;
  /** Indented warning, always shown regardless of verbosity. */
  warn(message: string): void;
}

export function createStepReporter(context: {
  verbose: boolean;
  silent: boolean;
}): StepReporter {
  return {
    note(message: string) {
      if (context.silent || !context.verbose) return;
      terminal.verbose(message);
    },
    warn(message: string) {
      if (context.silent) return;
      terminal.warning(message);
    },
  };
}

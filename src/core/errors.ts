// CLI error hierarchy
//
// Used in place of process.exit() throughout the codebase so that CLI
// control flow (declined prompts, missing preconditions, cancellations)
// is testable: callers can assert on the thrown error type instead of
// the process dying mid-test.
//
// A single top-level handler (see cli/index.ts's parseAsync().catch())
// is responsible for turning these into process.exit() calls. Nothing
// else in the codebase should call process.exit() directly.

/** Base class for expected CLI errors (not bugs). */
export class CliError extends Error {
  constructor(
    message: string,
    public readonly exitCode: number = 1,
    public readonly fix?: string | string[],
  ) {
    super(message);
    this.name = "CliError";
  }
}

/**
 * The user cancelled an interactive prompt (Ctrl+C, clack's cancel()).
 *
 * clack's cancel() already renders its own cancellation UI to the
 * terminal, so nothing downstream (pipeline runner, global handler)
 * should print an additional message for this error type — only exit
 * with the right code.
 */
export class UserCancelledError extends CliError {
  constructor() {
    super("Operation cancelled", 0);
    this.name = "UserCancelledError";
  }
}

/** A required precondition (framework, router, etc.) was not met. */
export class PreconditionError extends CliError {
  constructor(message: string, fix?: string | string[]) {
    super(message, 1, fix);
    this.name = "PreconditionError";
  }
}

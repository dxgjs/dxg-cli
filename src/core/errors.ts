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

/**
 * Stable, machine-readable identifier for an expected CLI error.
 *
 * These strings are part of the CLI's contract: they surface in
 * user-facing output and (later) in `--json` payloads, so downstream
 * tooling and scripts can branch on them. Treat them like an enum —
 * add new members, but never rename or repurpose an existing one.
 */
export type ErrorCode =
  // Generic fallback for a CliError thrown without a specific code.
  | "CLI_ERROR"
  // The user aborted an interactive prompt (Ctrl+C / clack cancel).
  | "USER_CANCELLED"
  // The user deliberately declined an optional step.
  | "OPERATION_ABORTED"
  // A required precondition (framework, router, …) was not met.
  | "PRECONDITION_FAILED"
  // No supported framework was detected in the target project.
  | "FRAMEWORK_NOT_DETECTED"
  // The detected router is incompatible with the requested feature.
  | "ROUTER_UNSUPPORTED"
  // A CLI argument was malformed or outside the allowed set.
  | "INVALID_ARGUMENT"
  // A feature was requested that depends on another not-yet-present one.
  | "DEPENDENCY_REQUIRED"
  // A non-interactive run hit a decision that needs confirmation.
  | "CONFIRMATION_REQUIRED"
  // The requested ORM is unknown or not implemented yet.
  | "ORM_UNSUPPORTED"
  // Prisma cannot be initialized because its directory is occupied.
  | "PRISMA_INIT_BLOCKED"
  // Refused to run something outside the project root (safety guard).
  | "UNSAFE_PATH"
  // A spawned package-manager / external command exited non-zero.
  | "PACKAGE_MANAGER_FAILED";

/**
 * Whose problem is it? Drives how the top-level handler frames the
 * error and helps triage: a `bug` is on us, an `environment` failure is
 * the machine/network, a `user` error is a fixable input or precondition.
 */
export type ErrorKind = "user" | "environment" | "bug";

export interface CliErrorOptions {
  /** Stable machine-readable code. Defaults to "CLI_ERROR". */
  code?: ErrorCode;
  /** Whose problem is it. Defaults to "user". */
  kind?: ErrorKind;
  /** Process exit code. Defaults to 1. */
  exitCode?: number;
  /** Actionable remediation shown under "Fix:". */
  fix?: string | string[];
  /** Underlying error, surfaced with --debug. */
  cause?: unknown;
}

/** Base class for expected CLI errors (not bugs). */
export class CliError extends Error {
  readonly code: ErrorCode;
  readonly kind: ErrorKind;
  readonly exitCode: number;
  readonly fix?: string | string[];

  constructor(message: string, options: CliErrorOptions = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "CliError";
    this.code = options.code ?? "CLI_ERROR";
    this.kind = options.kind ?? "user";
    this.exitCode = options.exitCode ?? 1;
    this.fix = options.fix;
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
    super("Operation cancelled", {
      code: "USER_CANCELLED",
      kind: "user",
      exitCode: 0,
    });
    this.name = "UserCancelledError";
  }
}

/** A required precondition (framework, router, etc.) was not met. */
export class PreconditionError extends CliError {
  constructor(
    message: string,
    fix?: string | string[],
    code: ErrorCode = "PRECONDITION_FAILED",
  ) {
    super(message, { code, kind: "user", exitCode: 1, fix });
    this.name = "PreconditionError";
  }
}

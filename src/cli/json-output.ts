// --json output contract
//
// When `--json` is set, stdout carries exactly one machine-readable
// envelope describing the outcome — all human output is silenced so the
// stream stays parseable. The shape is a stable contract (see `dxg`
// version field); grow it additively, never repurpose a field.

import type { ProjectContext, PipelineOperation } from "../core/context/types";
import { CliError, type ErrorCode, type ErrorKind } from "../core/errors";
import { displayPath } from "../core/terminal";
import { redact } from "../core/terminal/redact";

/** Bump when the envelope shape changes in a breaking way. */
export const JSON_SCHEMA_VERSION = 1;

export interface JsonOperation {
  /** Unique identifier for the operation */
  id: string;
  /** Status of the operation */
  status: 'success' | 'skipped' | 'failed';
  /** Optional message describing the operation */
  message?: string;
  /** Optional additional details */
  details?: any;
  /** Type of operation (create, install, etc.) */
  type: PipelineOperation["type"];
  /** Optional file path */
  path?: string;
  /** Optional step name */
  step?: string;
}

export interface JsonError {
  /** Short title of the error */
  title: string;
  /** Optional machine-readable error code */
  code?: string;
  /** Explanation of why the error occurred */
  reason: string;
  /** Suggested fixes */
  fixes?: string[];
}

export interface JsonResult {
  /** Overall outcome of the command */
  status: 'success' | 'error' | 'warning';
  /** Optional human-readable message summarizing the outcome */
  message?: string;
}

export interface JsonEnvelope {
  /** Schema version */
  dxg: number;
  /** Command that produced this output */
  command: string;
  /** Overall result */
  result: JsonResult;
  /** List of operations performed */
  operations: JsonOperation[];
  /** Diagnostic information */
  diagnostics: Record<string, any>;
  /** Warnings encountered */
  warnings: Array<{ code?: string; message: string }>;
  /** Suggested next steps */
  nextSteps: Array<{ description: string; command?: string }>;
  /** Whether the command was run in dry-run mode */
  dryRun: boolean;
  /** Errors encountered */
  errors: JsonError[];
}

export function toJsonOperation(op: PipelineOperation): JsonOperation {
  const base: any = {
    id: `${op.type}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    type: op.type,
    status: op.type === 'skip' ? 'skipped' : op.skipReason ? 'skipped' : 'success',
    message: redact(op.description),
  };
  if (op.filePath) {
    base.path = redact(displayPath(op.filePath));
  }
  if (op.stepName) {
    base.step = op.stepName;
  }
  if (op.type === 'skip') {
    base.message = `Skipped: ${op.skipReason ?? op.description}`;
  } else if (op.skipReason) {
    base.message = `Skipped: ${op.skipReason}`;
  }
  return base;
}

function toFixArray(fix: string | string[] | undefined): string[] {
  if (Array.isArray(fix)) return fix.map((f) => redact(f));
  if (typeof fix === "string") return [redact(fix)];
  return [];
}

/** Normalize any thrown value into the envelope's error shape. */
export function toJsonError(error: unknown): JsonError {
  if (error instanceof CliError) {
    return {
      title: error.message,
      code: error.code,
      reason: error.message,
      fixes: toFixArray(error.fix),
    };
  }

  const message =
    error instanceof Error ? error.message : String(error ?? "Unknown error");
  return {
    title: "Internal Error",
    code: "INTERNAL_ERROR",
    reason: message,
    fixes: [],
  };
}

export interface BuildEnvelopeInput {
  command: string;
  version: string;
  context: Pick<ProjectContext, "operations" | "mode"> | null;
  error?: unknown;
}

export function buildJsonEnvelope({
  command,
  version,
  context,
  error,
}: BuildEnvelopeInput): JsonEnvelope {
  // Out-of-scope skips (a base precondition already satisfied by a parent
  // command, only checked because a sub-flag run had to) are noise the
  // consumer can't act on — drop them so the envelope matches what the
  // human summary shows. Additive: no field removed, schema version stays 1.
  const operations = (context?.operations ?? [])
    .filter(
      (op) => !(op.type === "skip" && op.skipReason === "out-of-scope"),
    )
    .map(toJsonOperation);

  // Determine result status based on error presence
  let resultStatus: 'success' | 'error' | 'warning' = 'success';
  let resultMessage: string | undefined;

  if (error !== undefined) {
    resultStatus = 'error';
    resultMessage = error instanceof Error ? error.message : String(error);
  }

  return {
    dxg: JSON_SCHEMA_VERSION,
    command,
    result: {
      status: resultStatus,
      message: resultMessage,
    },
    operations,
    diagnostics: {}, // Will be populated by individual commands
    warnings: [],    // Will be populated by individual commands
    nextSteps: [],   // Will be populated by individual commands
    dryRun: context?.mode === "dry-run" || false,
    errors: error !== undefined ? [toJsonError(error)] : [],
  };
}

/** Serialize the envelope for stdout (pretty-printed, one trailing newline). */
export function serializeEnvelope(envelope: JsonEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}

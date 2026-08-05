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
  type: PipelineOperation["type"];
  description: string;
  path?: string;
  step?: string;
}

export interface JsonError {
  code: ErrorCode | string;
  kind: ErrorKind;
  message: string;
  fix: string[];
}

export interface JsonEnvelope {
  dxg: number;
  command: string;
  ok: boolean;
  mode: "live" | "dry-run";
  version: string;
  operations: JsonOperation[];
  error: JsonError | null;
}

function toJsonOperation(op: PipelineOperation): JsonOperation {
  return {
    type: op.type,
    description: redact(op.description),
    ...(op.filePath ? { path: redact(displayPath(op.filePath)) } : {}),
    ...(op.stepName ? { step: op.stepName } : {}),
  };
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
      code: error.code,
      kind: error.kind,
      message: redact(error.message),
      fix: toFixArray(error.fix),
    };
  }

  const message =
    error instanceof Error ? error.message : String(error ?? "Unknown error");
  return {
    code: "INTERNAL_ERROR",
    kind: "bug",
    message: redact(message),
    fix: [],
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
  return {
    dxg: JSON_SCHEMA_VERSION,
    command,
    ok: error === undefined,
    mode: context?.mode ?? "live",
    version,
    operations,
    error: error === undefined ? null : toJsonError(error),
  };
}

/** Serialize the envelope for stdout (pretty-printed, one trailing newline). */
export function serializeEnvelope(envelope: JsonEnvelope): string {
  return JSON.stringify(envelope, null, 2);
}

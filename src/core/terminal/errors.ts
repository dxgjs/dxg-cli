import { redact } from "./redact";

export interface TerminalErrorDetails {
  title: string;
  reason?: string;
  fix?: string | string[];
  cause?: unknown;
  /** Stable machine-readable error code, rendered next to the title. */
  code?: string;
}

export interface FormattedTerminalError {
  title: string;
  reason: string;
  fixes: string[];
  debug: unknown;
  code?: string;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "An unexpected error occurred";
}

function debugMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error, null, 2);
  } catch {
    return String(error);
  }
}

export function formatTerminalError(
  error: unknown,
  details?: Partial<TerminalErrorDetails>,
): FormattedTerminalError {
  const candidate = error as {
    reason?: unknown;
    fix?: unknown;
    cause?: unknown;
    code?: unknown;
  } | null;
  const reason =
    details?.reason ??
    (typeof candidate?.reason === "string" ? candidate.reason : undefined) ??
    errorMessage(error);
  const rawFix = details?.fix ?? candidate?.fix;
  const fixes = Array.isArray(rawFix)
    ? rawFix.map(String)
    : typeof rawFix === "string"
      ? [rawFix]
      : [];
  const code =
    details?.code ??
    (typeof candidate?.code === "string" ? candidate.code : undefined);

  // Redaction happens here, at the single boundary every error is
  // rendered through: reason/fix/debug are the fields most likely to
  // carry captured process output, stack traces, or env values.
  return {
    title: details?.title ?? "Command failed",
    reason: redact(reason),
    fixes: fixes.map((fix) => redact(fix)),
    debug: redact(debugMessage(details?.cause ?? candidate?.cause ?? error)),
    code,
  };
}

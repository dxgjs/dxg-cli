export interface TerminalErrorDetails {
  title: string;
  reason?: string;
  fix?: string | string[];
  cause?: unknown;
}

export interface FormattedTerminalError {
  title: string;
  reason: string;
  fixes: string[];
  debug: unknown;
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

  return {
    title: details?.title ?? "Command failed",
    reason,
    fixes,
    debug: debugMessage(details?.cause ?? candidate?.cause ?? error),
  };
}

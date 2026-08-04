import os from "node:os";

// Systematic redaction for anything that funnels into user-facing output.
//
// Two independent concerns, both applied at the terminal boundary so no
// single call site has to remember to sanitize:
//   1. Secrets — credentials embedded in connection strings, and values
//      of sensitive-looking environment keys. These routinely appear in
//      raw package-manager / child-process output captured on failure.
//   2. Absolute paths — leak the developer's machine layout (home dir,
//      project location) into error messages and, worse, into anything
//      they might paste into a bug report.

const REDACTED = "***";

/**
 * Patterns whose *value* portion must be masked. Each replacer keeps the
 * surrounding structure (key name, scheme, host) intact so the message
 * still reads sensibly — only the sensitive span is removed.
 */
const SECRET_REPLACERS: Array<(text: string) => string> = [
  // Credentials in a connection string: scheme://user:password@host
  (text) =>
    text.replace(
      /([a-z][a-z0-9+.-]*:\/\/[^:@\s/]+:)[^@\s/]+(@)/gi,
      `$1${REDACTED}$2`,
    ),
  // KEY=value / KEY: "value" for sensitive-looking keys. Matches the
  // value up to the next whitespace, quote, or (for URLs) end of token.
  (text) =>
    text.replace(
      /\b([A-Z0-9_]*(?:SECRET|PASSWORD|PASSWD|TOKEN|API[_-]?KEY|ACCESS[_-]?KEY|PRIVATE[_-]?KEY|CLIENT[_-]?SECRET)[A-Z0-9_]*)(\s*[=:]\s*)(["']?)[^\s"']+\3/gi,
      `$1$2$3${REDACTED}$3`,
    ),
  // Bearer / authorization tokens.
  (text) => text.replace(/\b(bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, `$1${REDACTED}`),
];

/** Mask credentials and sensitive key/value pairs anywhere in `text`. */
export function redactSecrets(text: string): string {
  return SECRET_REPLACERS.reduce((acc, replace) => replace(acc), text);
}

function pathVariants(p: string): string[] {
  if (!p) return [];
  const forward = p.replace(/\\/g, "/");
  const backward = p.replace(/\//g, "\\");
  // Longest first so nested paths (cwd under home) win before their parent.
  return [...new Set([p, forward, backward])].sort((a, b) => b.length - a.length);
}

/**
 * Replace occurrences of the current working directory with `.` and the
 * home directory with `~`, covering both path separators so Windows and
 * POSIX-style renderings of the same path are both caught.
 */
export function stripAbsolutePaths(
  text: string,
  cwd: string = safeCwd(),
  home: string = safeHomedir(),
): string {
  let out = text;
  for (const variant of pathVariants(cwd)) out = replaceAllLiteral(out, variant, ".");
  for (const variant of pathVariants(home)) out = replaceAllLiteral(out, variant, "~");
  return out;
}

/** Full sanitization pass: secrets first, then absolute paths. */
export function redact(text: string, cwd?: string, home?: string): string {
  return stripAbsolutePaths(redactSecrets(text), cwd, home);
}

function replaceAllLiteral(
  haystack: string,
  needle: string,
  replacement: string,
): string {
  if (!needle) return haystack;
  return haystack.split(needle).join(replacement);
}

function safeCwd(): string {
  try {
    return process.cwd();
  } catch {
    return "";
  }
}

function safeHomedir(): string {
  try {
    return os.homedir();
  } catch {
    return "";
  }
}

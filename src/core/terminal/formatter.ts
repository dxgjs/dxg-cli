import path from "node:path";
import { stripAbsolutePaths } from "./redact";

/** Keep user-facing output compact and prevent accidental absolute-path leaks. */
export function formatTerminalMessage(message: unknown): string {
  // Only path-stripping here: this runs on *all* output, including
  // instructional placeholders (e.g. a DATABASE_URL example), which
  // secret-masking would wrongly mangle. Secret redaction is applied in
  // the error path, where genuine captured process output flows.
  return stripAbsolutePaths(String(message ?? "").trim());
}

export function indent(message: string, spaces = 2): string {
  const prefix = " ".repeat(spaces);
  return message
    .split("\n")
    .map((line) => `${prefix}${line}`)
    .join("\n");
}

export function displayPath(filePath: string, cwd = process.cwd()): string {
  if (!path.isAbsolute(filePath)) return filePath;

  const relative = path.relative(cwd, filePath);
  if (relative && !relative.startsWith("..") && !path.isAbsolute(relative)) {
    return relative;
  }

  return path.basename(filePath);
}

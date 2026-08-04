// Object parser for deep merge
// Parses JS/TS object literals into entries, merges them, and reconstructs
// Preserves trailing comments on values
// Handles function calls as expression values (e.g., fn(arg, {...}))

import {
  Project,
  SyntaxKind,
  type ObjectLiteralExpression,
  type PropertyAssignment,
} from "ts-morph";
import {
  findLineCommentIndex,
  getLeadingWhitespace,
  trimQuotes,
  trimTrailingComma,
} from "./text-utils";

export interface ObjEntry {
  key: string;
  keyRaw: string;
  value: ObjValue;
  indent: string;
  trailingComment?: string;
}

export interface ObjValue {
  kind:
    | "string"
    | "number"
    | "boolean"
    | "null"
    | "undefined"
    | "object"
    | "array"
    | "expression";
  raw: string;
  entries?: ObjEntry[];
  items?: string[];
}

export interface MergedEntry {
  key: string;
  keyRaw: string;
  value: ObjValue;
  indent: string;
  trailingComment?: string;
  action: "inject" | "keep" | "skip" | "conflict" | "merged";
}

/**
 * Parse a JS/TS object literal string into a list of entries.
 */
export function parseObjectEntries(raw: string): ObjEntry[] {
  const entries: ObjEntry[] = [];
  const inner = extractInner(raw);

  if (!inner) return entries;

  const lines = inner.split("\n");
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("/*")) {
      i++;
      continue;
    }

    const indent = getLeadingWhitespace(line);

    // Capture trailing comment before cleaning
    const commentIndex = findLineCommentIndex(trimmed);
    const trailingComment =
      commentIndex >= 0 ? trimmed.slice(commentIndex) : undefined;
    const cleanLine = trailingComment
      ? trimmed.slice(0, -trailingComment.length).trim()
      : trimmed;

    // Find the colon separator on the cleaned line
    const colonIndex = findColonIndex(cleanLine);
    if (colonIndex === -1) {
      i++;
      continue;
    }

    const keyRaw = cleanLine.slice(0, colonIndex).trim();
    const key = trimQuotes(keyRaw);
    let valueRaw = trimTrailingComma(cleanLine.slice(colonIndex + 1).trim());

    // If value starts with { and doesn't contain arrow functions, capture the full multi-line object
    if (valueRaw.startsWith("{") && !valueRaw.includes("=>")) {
      const fullObj = extractMultiLineValue(lines, i, "{", "}");
      if (fullObj) {
        valueRaw = fullObj.value;
        i = fullObj.endLine;
      }
    }

    // If value starts with { and contains =>, capture full object first, then parse with ts-morph
    if (valueRaw.startsWith("{") && valueRaw.includes("=>")) {
      // First capture the full multi-line object
      const fullObj = extractMultiLineValue(lines, i, "{", "}");
      if (fullObj) {
        valueRaw = fullObj.value;
        i = fullObj.endLine;
      }
    }

    // If value starts with [, capture the full multi-line array
    if (valueRaw.startsWith("[")) {
      const fullArr = extractMultiLineValue(lines, i, "[", "]");
      if (fullArr) {
        valueRaw = fullArr.value;
        i = fullArr.endLine;
      }
    }

    // If value is a function call spanning multiple lines, capture it
    if (valueRaw.includes("(") && !isBalanced(valueRaw)) {
      const fullExpr = extractMultiLineExpression(lines, i);
      if (fullExpr) {
        valueRaw = fullExpr.value;
        i = fullExpr.endLine;
      }
    }

    const value = parseValue(valueRaw);
    entries.push({ key, keyRaw, value, indent, trailingComment });
    i++;
  }

  return entries;
}

function isBalanced(str: string): boolean {
  let parens = 0;
  let braces = 0;
  let brackets = 0;
  let inString: string | null = null;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === inString) inString = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inString = c;
      continue;
    }
    if (c === "(") parens++;
    if (c === ")") parens--;
    if (c === "{") braces++;
    if (c === "}") braces--;
    if (c === "[") brackets++;
    if (c === "]") brackets--;
  }

  return parens === 0 && braces === 0 && brackets === 0;
}

function extractMultiLineExpression(
  lines: string[],
  startLine: number,
): { value: string; endLine: number } | null {
  const parts: string[] = [];
  let j = startLine;
  const firstLine = lines[startLine].trim();

  const colonIndex = findColonIndex(firstLine);
  const valueStart =
    colonIndex !== -1 ? firstLine.slice(colonIndex + 1).trim() : firstLine;
  parts.push(valueStart);

  if (isBalanced(valueStart)) {
    const clean = trimTrailingComma(valueStart);
    return { value: clean, endLine: j };
  }

  j++;
  while (j < lines.length) {
    const line = lines[j];
    parts.push(line);
    const combined = parts.join("\n");
    if (isBalanced(combined)) {
      // Remove trailing comma if present
      const clean = trimTrailingComma(combined);
      return { value: clean, endLine: j };
    }
    j++;
  }

  return null;
}

function findColonIndex(str: string): number {
  let inString: string | null = null;
  for (let i = 0; i < str.length; i++) {
    const c = str[i];
    if (inString) {
      if (c === "\\") {
        i++;
        continue;
      }
      if (c === inString) inString = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inString = c;
      continue;
    }
    if (c === ":") return i;
  }
  return -1;
}

function extractMultiLineValue(
  lines: string[],
  startLine: number,
  open: string,
  close: string,
): { value: string; endLine: number } | null {
  const parts: string[] = [];
  let depth = 0;
  let j = startLine;

  const firstLine = lines[startLine];
  const trimmed = firstLine.trim();

  const colonIndex = findColonIndex(trimmed);
  const openIndex =
    colonIndex !== -1
      ? trimmed.indexOf(open, colonIndex)
      : trimmed.indexOf(open);

  if (openIndex === -1) return null;

  const valuePart = trimmed.slice(openIndex);
  parts.push(valuePart);

  // Count braces, but skip those inside strings
  let inString: string | null = null;
  for (let k = 0; k < valuePart.length; k++) {
    const c = valuePart[k];
    if (inString) {
      if (c === "\\") {
        k++;
        continue;
      }
      if (c === inString) inString = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") {
      inString = c;
      continue;
    }
    if (c === open) depth++;
    else if (c === close) depth--;
  }

  if (depth === 0) {
    return { value: valuePart, endLine: j };
  }

  // Read subsequent lines
  j++;
  inString = null;
  while (j < lines.length && depth > 0) {
    const line = lines[j];
    parts.push(line);
    for (const c of line) {
      if (inString) {
        if (c === "\\") continue;
        if (c === inString) inString = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        inString = c;
        continue;
      }
      if (c === open) depth++;
      else if (c === close) depth--;
    }
    if (depth === 0) break;
    j++;
  }

  return { value: parts.join("\n"), endLine: j };
}

function extractInner(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start === -1) return null;

  const end = raw.lastIndexOf("}");
  if (end === -1) return null;

  return raw.slice(start + 1, end);
}

function parseValue(raw: string): ObjValue {
  const trimmed = raw.trim();

  // String (template literal)
  if (trimmed.startsWith("`") && trimmed.endsWith("`")) {
    return { kind: "string", raw: trimmed };
  }

  // String
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return { kind: "string", raw: trimmed };
  }

  // Boolean
  if (trimmed === "true" || trimmed === "false") {
    return { kind: "boolean", raw: trimmed };
  }

  // Null / Undefined
  if (trimmed === "null") return { kind: "null", raw: trimmed };
  if (trimmed === "undefined") return { kind: "undefined", raw: trimmed };

  // Number
  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return { kind: "number", raw: trimmed };
  }

  // Expression with function call: fn(...) or fn(arg, {...})
  if (trimmed.includes("(")) {
    return { kind: "expression", raw: trimmed };
  }

  // Object — use ts-morph for complex objects with arrow functions
  if (trimmed.startsWith("{")) {
    if (trimmed.includes("=>")) {
      return parseComplexObjectWithTsMorph(trimmed);
    }
    const entries = parseObjectEntries(trimmed);
    return { kind: "object", raw: trimmed, entries };
  }

  // Array
  if (trimmed.startsWith("[")) {
    return { kind: "array", raw: trimmed };
  }

  // Simple expression (variable, etc.)
  return { kind: "expression", raw: trimmed };
}

function parseComplexObjectWithTsMorph(raw: string): ObjValue {
  try {
    const project = new Project({ useInMemoryFileSystem: true });
    const tempFile = project.createSourceFile(
      "__temp__.ts",
      `const __obj__ = ${raw};`,
      { overwrite: true },
    );

    const varDecl = tempFile.getVariableDeclaration("__obj__");
    if (!varDecl) throw new Error("Failed to parse");

    const initializer = varDecl.getInitializer();
    if (
      !initializer ||
      initializer.getKind() !== SyntaxKind.ObjectLiteralExpression
    ) {
      throw new Error("Not an object literal");
    }

    const objLiteral = initializer as ObjectLiteralExpression;
    const entries: ObjEntry[] = [];

    for (const prop of objLiteral.getProperties()) {
      if (prop.getKind() !== SyntaxKind.PropertyAssignment) continue;

      const assignment = prop as PropertyAssignment;
      const key = assignment.getName();
      const keyRaw = assignment.getNameNode().getText();
      const valueRaw = assignment.getInitializer()?.getText() ?? "";

      let value: ObjValue;
      const init = assignment.getInitializer();

      if (!init) {
        value = { kind: "undefined", raw: "undefined" };
      } else if (init.getKind() === SyntaxKind.ObjectLiteralExpression) {
        value = parseComplexObjectWithTsMorph(init.getText());
      } else if (
        init.getKind() === SyntaxKind.StringLiteral ||
        init.getKind() === SyntaxKind.NoSubstitutionTemplateLiteral
      ) {
        value = { kind: "string", raw: valueRaw };
      } else if (init.getKind() === SyntaxKind.NumericLiteral) {
        value = { kind: "number", raw: valueRaw };
      } else if (
        init.getKind() === SyntaxKind.TrueKeyword ||
        init.getKind() === SyntaxKind.FalseKeyword
      ) {
        value = { kind: "boolean", raw: valueRaw };
      } else if (init.getKind() === SyntaxKind.NullKeyword) {
        value = { kind: "null", raw: "null" };
      } else if (init.getKind() === SyntaxKind.ArrayLiteralExpression) {
        value = { kind: "array", raw: valueRaw };
      } else {
        value = { kind: "expression", raw: valueRaw };
      }

      // Get trailing comment
      const trailingComments = assignment.getTrailingCommentRanges();
      let trailingComment: string | undefined;
      if (trailingComments.length > 0) {
        const fullText = tempFile.getFullText();
        const start = trailingComments[0].getPos();
        const end = trailingComments[trailingComments.length - 1].getEnd();
        trailingComment = fullText.slice(start, end).trim();
      }

      entries.push({
        key,
        keyRaw,
        value,
        indent: "  ",
        trailingComment,
      });
    }

    tempFile.delete();
    return { kind: "object", raw, entries };
  } catch {
    // Fallback: treat as expression
    return { kind: "expression", raw };
  }
}

/**
 * Reconstruct a JS object string from merged entries.
 * Preserves trailing comments on values.
 * Avoids double commas by checking if value already ends with comma.
 */
export function reconstructObject(
  entries: (MergedEntry | ObjEntry)[],
  baseIndent: string,
  innerIndent: string,
): string {
  if (entries.length === 0) return "{}";

  const lines: string[] = ["{"];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const isObjectOrArray =
      entry.value.kind === "object" || entry.value.kind === "array";
    const rawEndsWithComma =
      !isObjectOrArray && entry.value.raw.trimEnd().endsWith(",");
    const comma = i < entries.length - 1 && !rawEndsWithComma ? "," : "";
    const keyStr = entry.keyRaw.match(/^[a-zA-Z_$][\w$]*$/)
      ? entry.keyRaw
      : entry.keyRaw;
    const trail = (entry as ObjEntry).trailingComment
      ? " " + (entry as ObjEntry).trailingComment
      : "";

    if (
      entry.value.kind === "object" &&
      entry.value.entries &&
      entry.value.entries.length > 0
    ) {
      const childIndent = innerIndent + "  ";
      const childStr = reconstructObject(
        entry.value.entries,
        innerIndent,
        childIndent,
      );
      lines.push(`${innerIndent}${keyStr}: ${childStr}${comma}${trail}`);
    } else if (entry.value.kind === "object") {
      lines.push(`${innerIndent}${keyStr}: {}${comma}${trail}`);
    } else if (entry.value.kind === "array") {
      lines.push(`${innerIndent}${keyStr}: ${entry.value.raw}${comma}${trail}`);
    } else {
      lines.push(`${innerIndent}${keyStr}: ${entry.value.raw}${comma}${trail}`);
    }
  }

  lines.push(`${baseIndent}}`);
  return lines.join("\n");
}

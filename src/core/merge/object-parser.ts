import {
  Project,
  SyntaxKind,
  type ObjectLiteralExpression,
  type PropertyAssignment,
} from "ts-morph";
import {
  findFirstCommentIndex,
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
  /**
   * True for a spread element (`...foo`) rather than a `key: value` pair.
   * Spreads used to have no colon, so the parser just skipped the line —
   * silently dropping `...foo` (and, worse, any override semantics it
   * carried) from the reconstructed object. See parseObjectEntries.
   */
  isSpread?: boolean;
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
  isSpread?: boolean;
}

/**
 * Parse a JS/TS object literal string into a list of entries.
 */
export function parseObjectEntries(raw: string): ObjEntry[] {
  const entries: ObjEntry[] = [];
  const inner = extractInner(raw);

  if (!inner) return entries;

  // Split the inner string by top-level commas to get property strings
  const propertyStrings = splitByTopLevelCommas(inner);

  let spreadCounter = 0;

  for (const propStr of propertyStrings) {
    const trimmed = propStr.trim();
    if (!trimmed) continue;

    // Check if this is a spread element (no colon at the top level)
    if (!hasTopLevelColon(trimmed)) {
      // It's a spread
      // Extract the spread raw text (should be the entire trimmed string, possibly with a trailing comma? but we split by commas so no trailing comma)
      let spreadRaw = trimmed;
      // Remove trailing comma if present (shouldn't happen because we split by commas, but just in case)
      if (spreadRaw.endsWith(",")) {
        spreadRaw = spreadRaw.slice(0, -1).trimEnd();
      }
      spreadCounter++;
      entries.push({
        key: `...spread${spreadCounter}`,
        keyRaw: spreadRaw,
        value: { kind: "expression", raw: spreadRaw },
        indent: getLeadingWhitespace(propStr), // indent of the original property string
        trailingComment: undefined, // we don't handle trailing comments on spreads for simplicity
        isSpread: true,
      });
      continue;
    }

    // It's a regular key-value property
    // Split into key and value by the top-level colon
    const colonIndex = findTopLevelColon(trimmed);
    const keyRaw = trimmed.slice(0, colonIndex).trim();
    let valueRaw = trimmed.slice(colonIndex + 1).trim();

    // Find the key (trimmed keyRaw, but also handle quoted keys)
    const key = trimQuotes(keyRaw);

    // Get indent from the original property string
    const indent = getLeadingWhitespace(propStr);

    // Check for trailing comment in the value string
    const commentIndex = findFirstCommentIndex(valueRaw);
    const trailingComment =
      commentIndex >= 0 ? valueRaw.slice(commentIndex) : undefined;

    // If we found a trailing comment, remove it from the valueRaw
    if (trailingComment !== undefined) {
      valueRaw = valueRaw.slice(0, commentIndex).trimEnd();

      // If the valueRaw now ends with a comma, remove it (it was the separator)
      if (valueRaw.endsWith(",")) {
        valueRaw = valueRaw.slice(0, -1).trimEnd();
      }
    }

    // Parse the value
    const value = parseValue(valueRaw);

    entries.push({
      key,
      keyRaw,
      value,
      indent,
      trailingComment,
    });
  }

  return entries;
}

/**
 * Split a string by commas that are at the top level (not inside {}, [], (), or string literals).
 */
function splitByTopLevelCommas(str: string): string[] {
  const parts: string[] = [];
  let current = '';
  let braces = 0;
  let brackets = 0;
  let parens = 0;
  let inString: string | null = null; // null, or '"', "'", or '`'

  for (let i = 0; i < str.length; i++) {
    const c = str[i];

    if (inString) {
      if (c === '\\\\') {
        // Escape next character
        current += c;
        i++;
        if (i < str.length) {
          current += str[i];
        }
        continue;
      }
      if (c === inString) {
        inString = null;
      }
      current += c;
      continue;
    }

    if (c === '"' || c === "'" || c === '`') {
      inString = c;
      current += c;
      continue;
    }

    if (c === '{') {
      braces++;
      current += c;
      continue;
    }
    if (c === '}') {
      braces--;
      current += c;
      continue;
    }
    if (c === '[') {
      brackets++;
      current += c;
      continue;
    }
    if (c === ']') {
      brackets--;
      current += c;
      continue;
    }
    if (c === '(') {
      parens++;
      current += c;
      continue;
    }
    if (c === ')') {
      parens--;
      current += c;
      continue;
    }

    if (c === ',' && braces === 0 && brackets === 0 && parens === 0) {
      // Top-level comma: split here
      parts.push(current);
      current = '';
      continue;
    }

    current += c;
  }

  // Push the last part
  parts.push(current);
  return parts;
}

/**
 * Check if the string has a colon at the top level (not inside {}, [], (), or string literals).
 */
function hasTopLevelColon(str: string): boolean {
  let braces = 0;
  let brackets = 0;
  let parens = 0;
  let inString: string | null = null;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];

    if (inString) {
      if (c === '\\\\') {
        i++;
        continue;
      }
      if (c === inString) {
        inString = null;
      }
      continue;
    }

    if (c === '"' || c === "'" || c === '`') {
      inString = c;
      continue;
    }

    if (c === '{') {
      braces++;
      continue;
    }
    if (c === '}') {
      braces--;
      continue;
    }
    if (c === '[') {
      brackets++;
      continue;
    }
    if (c === ']') {
      brackets--;
      continue;
    }
    if (c === '(') {
      parens++;
      continue;
    }
    if (c === ')') {
      parens--;
      continue;
    }

    if (c === ':' && braces === 0 && brackets === 0 && parens === 0) {
      return true;
    }
  }

  return false;
}

/**
 * Find the index of the top-level colon (not inside {}, [], (), or string literals).
 */
function findTopLevelColon(str: string): number {
  let braces = 0;
  let brackets = 0;
  let parens = 0;
  let inString: string | null = null;

  for (let i = 0; i < str.length; i++) {
    const c = str[i];

    if (inString) {
      if (c === '\\\\') {
        i++;
        continue;
      }
      if (c === inString) {
        inString = null;
      }
      continue;
    }

    if (c === '"' || c === "'" || c === '`') {
      inString = c;
      continue;
    }

    if (c === '{') {
      braces++;
      continue;
    }
    if (c === '}') {
      braces--;
      continue;
    }
    if (c === '[') {
      brackets++;
      continue;
    }
    if (c === ']') {
      brackets--;
      continue;
    }
    if (c === '(') {
      parens++;
      continue;
    }
    if (c === ')') {
      parens--;
      continue;
    }

    if (c === ':' && braces === 0 && brackets === 0 && parens === 0) {
      return i;
    }
  }

  return -1; // should not happen if hasTopLevelColon returned true
}

/**
 * Extract the inner content between the outer braces of an object literal.
 */
function extractInner(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start === -1) return null;

  const end = raw.lastIndexOf("}");
  if (end === -1) return null;

  return raw.slice(start + 1, end);
}

/**
 * Check if a string is balanced in terms of braces, brackets, and parentheses.
 * Also handles string literals to avoid counting brackets inside them.
 */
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

/**
 * Extract a multi-line expression that may be unbalanced.
 * Used for spread elements and function calls.
 */
function extractMultiLineExpression(
  lines: string[],
  startLine: number,
): { value: string; endLine: number } | null {
  const parts: string[] = [];
  let j = startLine;
  const firstLine = lines[startLine].trim();
  const valueStart =
    firstLine.indexOf(":") !== -1
      ? firstLine.slice(firstLine.indexOf(":") + 1).trim()
      : firstLine;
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

/**
 * Extract a multi-line value (object or array) given the opening and closing characters.
 */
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
    if (depth === 0) break;
    j++;
  }

  return { value: parts.join("\n"), endLine: j };
}

/**
 * Find the colon index in a string, ignoring escaped quotes.
 */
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

/**
 * Parse a raw string value into an ObjValue.
 */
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

/**
 * Parse a complex object with ts-morph (used when the object contains arrow functions).
 */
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
      } else if (
        init.getKind() === SyntaxKind.ObjectLiteralExpression
      ) {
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
    const trail = (entry as ObjEntry).trailingComment
      ? " " + (entry as ObjEntry).trailingComment
      : "";

    if (entry.isSpread) {
      lines.push(`${innerIndent}${entry.value.raw}${trail}${comma}`);
      continue;
    }

    const keyStr = entry.keyRaw.match(/^[a-zA-Z_$][\w$]*$/)
      ? entry.keyRaw
      : entry.keyRaw;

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
      lines.push(`${innerIndent}${keyStr}: ${childStr}${trail}${comma}`);
    } else if (entry.value.kind === "object") {
      lines.push(`${innerIndent}${keyStr}: {}${trail}${comma}`);
    } else if (entry.value.kind === "array") {
      lines.push(`${innerIndent}${keyStr}: ${entry.value.raw}${trail}${comma}`);
    } else {
      lines.push(`${innerIndent}${keyStr}: ${entry.value.raw}${trail}${comma}`);
    }
  }

  lines.push(`${baseIndent}}`);
  return lines.join("\n");
}
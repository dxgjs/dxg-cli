export function trimQuotes(text: string): string {
  if (text.length < 2) return text;

  const first = text[0];
  const last = text[text.length - 1];
  if (first === last && (first === '"' || first === "'" || first === "`")) {
    return text.slice(1, -1);
  }

  return text;
}

export function trimTrailingComma(text: string): string {
  let end = text.length;

  while (end > 0 && isWhitespace(text[end - 1])) {
    end--;
  }

  if (end > 0 && text[end - 1] === ",") {
    return text.slice(0, end - 1).trimEnd();
  }

  return text.trimEnd();
}

export function getLeadingWhitespace(text: string): string {
  let end = 0;
  while (end < text.length && isIndentChar(text[end])) end++;
  return text.slice(0, end);
}

export function isIdentifier(text: string): boolean {
  if (text.length === 0) return false;
  if (!isIdentifierStart(text[0])) return false;

  for (let i = 1; i < text.length; i++) {
    if (!isIdentifierPart(text[i])) return false;
  }

  return true;
}

export function readIdentifierToken(
  text: string,
  startIndex = 0,
): { value: string; endIndex: number } | null {
  if (startIndex >= text.length) return null;
  if (!isIdentifierStart(text[startIndex])) return null;

  let endIndex = startIndex + 1;
  while (endIndex < text.length && isIdentifierPart(text[endIndex])) {
    endIndex++;
  }

  return { value: text.slice(startIndex, endIndex), endIndex };
}

export function findLineCommentIndex(text: string): number {
  let inString: string | null = null;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (char === "\\") {
        i++;
        continue;
      }

      if (char === inString) {
        inString = null;
      }

      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      inString = char;
      continue;
    }

    if (char === "/" && text[i + 1] === "/") {
      return i;
    }
  }

  return -1;
}

export function findBlockCommentIndex(text: string): number {
  let inString: string | null = null;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (inString) {
      if (char === "\\") {
        i++;
        continue;
      }

      if (char === inString) {
        inString = null;
      }
      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      inString = char;
      continue;
    }

    if (char === "/" && text[i + 1] === "*") {
      return i;
    }
  }

  return -1;
}

export function findFirstCommentIndex(text: string): number {
  const lineCommentIndex = findLineCommentIndex(text);
  const blockCommentIndex = findBlockCommentIndex(text);

  if (lineCommentIndex === -1 && blockCommentIndex === -1) {
    return -1;
  }

  if (lineCommentIndex === -1) {
    return blockCommentIndex;
  }

  if (blockCommentIndex === -1) {
    return lineCommentIndex;
  }

  return Math.min(lineCommentIndex, blockCommentIndex);
}

export function normalizeWhitespace(text: string): string {
  let output = "";
  let pendingSpace = false;

  for (const char of text) {
    const isWhitespace =
      char === " " || char === "\t" || char === "\n" || char === "\r";

    if (isWhitespace) {
      pendingSpace = true;
      continue;
    }

    if (pendingSpace && output.length > 0) {
      output += " ";
    }

    output += char;
    pendingSpace = false;
  }

  return output.trim();
}

export function squashBlankLines(text: string): string {
  const lines = text.split("\n");
  const output: string[] = [];
  let consecutiveBlankLines = 0;

  for (const line of lines) {
    if (line.trim().length === 0) {
      consecutiveBlankLines++;
      if (consecutiveBlankLines > 1) continue;
    } else {
      consecutiveBlankLines = 0;
    }

    output.push(line);
  }

  return output.join("\n");
}

export function shortHash(text: string): string {
  // Small deterministic non-crypto hash (FNV-1a, 32-bit) rendered as 8 hex
  // chars. Used to key generic top-level statements (see extractor.ts) so
  // identical statements match across template/existing regardless of
  // where they sit in the file — collisions are astronomically unlikely
  // for this use (matching, not security), and Node's crypto module would
  // be overkill for a same-process, non-adversarial identity check.
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function isWhitespace(char: string): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r";
}

function isIndentChar(char: string): boolean {
  return char === " " || char === "\t";
}

function isIdentifierStart(char: string): boolean {
  return (
    (char >= "a" && char <= "z") ||
    (char >= "A" && char <= "Z") ||
    char === "_" ||
    char === "$"
  );
}

function isIdentifierPart(char: string): boolean {
  return isIdentifierStart(char) || (char >= "0" && char <= "9");
}

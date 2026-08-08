// Prisma schema parser
// Parses .prisma files into mergeable blocks

import type { MergeBlock, MergeField } from "../types";
import { readIdentifierToken } from "../text-utils";

export function parsePrismaBlocks(src: string): MergeBlock[] {
  const lines = src.split("\n");
  const blocks: MergeBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith("//")) {
      const commentLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith("//")) {
        commentLines.push(lines[i].trimEnd());
        i++;
      }
      const raw = commentLines.join("\n");
      blocks.push({
        kind: "comment",
        name: "",
        key: `comment::${raw.slice(0, 40)}`,
        raw,
        fields: [],
      });
      continue;
    }

    const header = parseBlockHeader(trimmed);
    if (header) {
      // Find the position of the opening brace in the original line
      const braceIndex = line.indexOf('{');
      if (braceIndex === -1) {
        // This shouldn't happen if parseBlockHeader returned true, but just in case
        i++;
        continue;
      }

      // Extract header prefix (up to and including the opening brace)
      const headerPrefix = line.slice(0, braceIndex + 1);

      const fields: MergeField[] = [];
      const bodyLines: string[] = [];
      let depth = 1;

      // Process the content after the opening brace on the same line as the first line to scan
      const contentAfterBrace = line.slice(braceIndex + 1);

      // We'll process lines in this order:
      // 1. contentAfterBrace (remaining part of the line with the opening brace)
      // 2. lines[i+1], lines[i+2], etc.

      const processLine = (lineContent: string, lineNum: number): boolean => {
        const trimmed = lineContent.trim();

        if (trimmed.includes("{")) {
          depth++;
        }

        let willClose = false;
        if (trimmed.includes("}") && depth === 1) {
          willClose = true;
        }

        // Process as potential field if we're inside the block
        if (depth > 0) {
          // We are inside the block, so we want to capture this line as part of the body.
          // However, if this line contains a closing brace that will close the block (i.e., after this line depth becomes 0),
          // then we only want the part before the closing brace.
          if (willClose) {
            // We will process the closing brace below, so we only want to add the part before the brace.
            const closeBraceIndex = lineContent.indexOf('}');
            const contentBeforeClose = lineContent.slice(0, closeBraceIndex);
            if (contentBeforeClose.trim()) {
              bodyLines.push(contentBeforeClose);
              // Now parse the field from contentBeforeClose
              const trimmedBefore = contentBeforeClose.trim();
              if (trimmedBefore && !trimmedBefore.startsWith("//")) {
                const fieldName = parseFieldName(trimmedBefore);
                fields.push({
                  name: fieldName,
                  raw: contentBeforeClose,
                  isDirective: trimmedBefore.startsWith("@@"),
                });
              }
            }
          } else {
            // We are inside the block and this line does not close the block, so add the entire line.
            bodyLines.push(lineContent);
            if (trimmed && !trimmed.startsWith("//")) {
              const fieldName = parseFieldName(trimmed);
              fields.push({
                name: fieldName,
                raw: lineContent,
                isDirective: trimmed.startsWith("@@"),
              });
            }
          }
        }

        // Check for closing brace
        if (trimmed.includes("}")) {
          depth--;
          if (depth === 0) {
            return true; // Done processing this block
          }
        }

        return false; // Continue processing
      };

      // Move past the header line (which contains the opening brace)
      i++;

      // Process the content after the brace on the same line (if any)
      let blockFinished = false;
      if (contentAfterBrace !== "") {
        if (processLine(contentAfterBrace, i)) {
          blockFinished = true;
        }
      }

      // If we haven't finished the block (i.e., we haven't found the closing brace yet),
      // process subsequent lines from the array.
      if (!blockFinished) {
        while (i < lines.length) {
          if (processLine(lines[i], i)) {
            i++; // Move past the line with the closing brace
            break;
          }
          i++;
        }
      }

      // Construct the raw and add the block
      const bodyContent = bodyLines.join('\n');
      let raw = headerPrefix;
      if (bodyContent !== "") {
        raw += '\n' + bodyContent + '\n}';
      } else {
        raw += '\n}';
      }

      blocks.push({
        kind: header.kind,
        name: header.name,
        key: `${header.kind}::${header.name}`,
        raw,
        fields,
      });
      continue;
    }

    blocks.push({
      kind: "raw",
      name: "",
      key: `raw::${trimmed.slice(0, 30)}`,
      raw: line.trimEnd(),
      fields: [],
    });
    i++;
  }

  return blocks;
}

function parseBlockHeader(
  line: string,
): {
  kind: "generator" | "datasource" | "model" | "enum";
  name: string;
} | null {
  const kinds = ["generator", "datasource", "model", "enum"] as const;

  for (const kind of kinds) {
    if (!line.startsWith(kind)) continue;

    let index = kind.length;
    while (index < line.length && isWhitespaceChar(line[index])) index++;

    const nameToken = readIdentifierToken(line, index);
    if (!nameToken) return null;

    index = nameToken.endIndex;
    while (index < line.length && isWhitespaceChar(line[index])) index++;

    if (line[index] !== "{") return null;

    return { kind, name: nameToken.value };
  }

  return null;
}

function parseFieldName(line: string): string {
  if (line.startsWith("@@")) {
    return readIdentifierToken(line, 2)?.value ?? line;
  }

  return readIdentifierToken(line, 0)?.value ?? line;
}

function isWhitespaceChar(char: string): boolean {
  return char === " " || char === "\t";
}

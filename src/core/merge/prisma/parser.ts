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
      const headerLine = line.trimEnd();
      const fields: MergeField[] = [];
      const bodyLines: string[] = [];
      let depth = 1;
      i++;

      while (i < lines.length && depth > 0) {
        const bodyLine = lines[i];
        const bodyTrimmed = bodyLine.trim();

        if (bodyTrimmed.includes("{")) depth++;
        if (bodyTrimmed.includes("}")) {
          depth--;
          if (depth === 0) {
            i++;
            break;
          }
        }

        bodyLines.push(bodyLine.trimEnd());

        if (bodyTrimmed && !bodyTrimmed.startsWith("//")) {
          const fieldName = parseFieldName(bodyTrimmed);
          fields.push({
            name: fieldName,
            raw: bodyLine.trimEnd(),
            isDirective: bodyTrimmed.startsWith("@@"),
          });
        }

        i++;
      }

      const raw = [headerLine, ...bodyLines, "}"].join("\n");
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

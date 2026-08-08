// Prisma schema merger
// Merges Prisma blocks field by field

import type {
  MergeBlock,
  MergeResult,
  MergeReportItem,
  ConflictStrategy,
} from "../types";
import { normalizeWhitespace, squashBlankLines } from "../text-utils";
import { parsePrismaBlocks } from "./parser";

export function mergePrisma(
  templateSrc: string,
  existingSrc: string,
  conflictStrategy: ConflictStrategy = "existing",
): MergeResult {
  const tBlocks = parsePrismaBlocks(templateSrc);
  const eBlocks = parsePrismaBlocks(existingSrc);
  const eMap = new Map(eBlocks.map((b) => [b.key, b]));
  const processedKeys = new Set<string>();
  const processedECommentBlocks = new Set<number>(); // Track which existing comment blocks have been used

  const outputParts: MergeBlock[] = [];
  const items: MergeReportItem[] = [];

  for (const tBlock of tBlocks) {
    const eBlock = eMap.get(tBlock.key);

    if (!eBlock) {
      // Special handling for comment blocks: if no exact match, look for any existing comment block
      if (tBlock.kind === "comment") {
        // Find first unused existing comment block
        let foundExistingComment = false;
        for (let i = 0; i < eBlocks.length; i++) {
          if (eBlocks[i].kind === "comment" && !processedECommentBlocks.has(i)) {
            // Use this existing comment block
            outputParts.push(eBlocks[i]);
            items.push({ action: "skip", key: eBlocks[i].key.slice(0, 30) });
            processedECommentBlocks.add(i);
            processedKeys.add(`eComment_${i}`); // Mark as processed to avoid double-processing
            foundExistingComment = true;
            break;
          }
        }

        if (foundExistingComment) {
          continue; // Skip the normal injection logic below
        }
        // Fall through to normal injection if no existing comment block found
      }

      outputParts.push(tBlock);
      items.push({ action: "inject", key: tBlock.name || tBlock.key });
      continue;
    }

    processedKeys.add(tBlock.key);

    if (tBlock.kind === "comment") {
      outputParts.push(eBlock);
      items.push({ action: "skip", key: tBlock.key.slice(0, 30) });
      continue;
    }

    if (normalizeWhitespace(tBlock.raw) === normalizeWhitespace(eBlock.raw)) {
      outputParts.push(eBlock);
      items.push({ action: "skip", key: `${tBlock.kind} ${tBlock.name}` });
      continue;
    }

    const mergedResult = mergeBlockFields(tBlock, eBlock, conflictStrategy);
    outputParts.push({ ...eBlock, raw: mergedResult.output });

    // Determine the appropriate action for the block
    let blockAction: MergeReportItem["action"] = "merged";
    if (mergedResult.fieldItems.some(field => field.action === "conflict")) {
      blockAction = "conflict";
    }

    items.push({
      action: blockAction,
      key: `${tBlock.kind} ${tBlock.name}`,
      fields: mergedResult.fieldItems,
    });
  }

  for (const eBlock of eBlocks) {
    if (!processedKeys.has(eBlock.key)) {
      // Skip if this is an existing comment block that was already used
      if (eBlock.kind === "comment") {
        const eIndex = eBlocks.indexOf(eBlock);
        if (eIndex !== -1 && processedECommentBlocks.has(eIndex)) {
          continue;
        }
      }

      if (eBlock.kind === "raw" && shouldSkipRawBlock(eBlock.raw)) {
        continue;
      }

      outputParts.push(eBlock);
      items.push({
        action: "keep",
        key: `${eBlock.kind} ${eBlock.name}`.trim() || eBlock.key,
      });
    }
  }

  let output = squashBlankLines(outputParts.map((p) => p.raw).join("\n\n"));
  if (output) {
    output = output.trim() + "\n";
  }

  return { output, items };
}

function mergeBlockFields(
  tBlock: MergeBlock,
  eBlock: MergeBlock,
  conflictStrategy: ConflictStrategy,
): { output: string; fieldItems: { action: string; name: string }[] } {
  const eFieldMap = new Map((eBlock.fields ?? []).map((f) => [f.name, f]));
  const processedNames = new Set<string>();
  const outputLines = [
    tBlock.raw.split("\n")[0].endsWith("{")
      ? tBlock.raw.split("\n")[0]
      : tBlock.raw.split("\n")[0] + " {",
  ];
  const fieldItems: { action: string; name: string }[] = [];

  for (const tField of tBlock.fields ?? []) {
    const eField = eFieldMap.get(tField.name);

    if (!eField) {
      outputLines.push(tField.raw);
      fieldItems.push({ action: "inject", name: tField.name });
      continue;
    }

    processedNames.add(tField.name);

    if (normalizeWhitespace(tField.raw) === normalizeWhitespace(eField.raw)) {
      outputLines.push(eField.raw);
      fieldItems.push({ action: "skip", name: eField.name });
    } else {
      const winner = conflictStrategy === "template" ? tField : eField;
      outputLines.push(winner.raw);
      fieldItems.push({ action: "conflict", name: tField.name });
    }
  }

  for (const eField of eBlock.fields ?? []) {
    if (!processedNames.has(eField.name)) {
      outputLines.push(eField.raw);
      fieldItems.push({ action: "keep", name: eField.name });
    }
  }

  outputLines.push("}");
  return { output: outputLines.join("\n"), fieldItems };
}

function shouldSkipRawBlock(raw: string): boolean {
  const trimmed = raw.trimStart();
  if (trimmed.startsWith("}") || trimmed.startsWith("@@")) return true;
  return startsWithIdentifierPair(trimmed);
}

function startsWithIdentifierPair(text: string): boolean {
  let index = 0;

  while (index < text.length && isWhitespaceChar(text[index])) index++;
  const first = readToken(text, index);
  if (!first) return false;

  index = first.endIndex;
  while (index < text.length && isWhitespaceChar(text[index])) index++;

  return readToken(text, index) !== null;
}

function readToken(
  text: string,
  startIndex: number,
): { value: string; endIndex: number } | null {
  if (startIndex >= text.length) return null;

  const first = text[startIndex];
  if (!isIdentifierStart(first)) return null;

  let endIndex = startIndex + 1;
  while (endIndex < text.length && isIdentifierPart(text[endIndex])) {
    endIndex++;
  }

  return { value: text.slice(startIndex, endIndex), endIndex };
}

function isWhitespaceChar(char: string): boolean {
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

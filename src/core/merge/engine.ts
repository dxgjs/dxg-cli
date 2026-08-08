// Merge engine - Orchestrator
// Coordinates extraction, import merging, deep merging, and conflict resolution

import type {
  MergeBlock,
  MergeResult,
  MergeReportItem,
  ConflictStrategy,
  FilePatch,
} from "./types";
import { extractBlocks } from "./extractor";
import { mergeImports } from "./import-merger";
import { tryDeepMerge } from "./deep-merge";
import { normalizeWhitespace, squashBlankLines } from "./text-utils";
import { Project, SyntaxKind } from "ts-morph";

/**
 * Merges a template source into an existing source file with conflict
 * resolution. Used to inject missing imports/blocks while preserving the
 * user's existing code (their file wins on conflicts unless
 * `conflictStrategy` is "template").
 *
 * @param templateSrc - The template content to merge in
 * @param existingSrc - The existing file content to merge into
 * @param conflictStrategy - Which source wins on unresolvable conflicts:
 *   "existing" (default, safe) or "template" (overwrites)
 * @returns The merged output plus a report of what was injected/kept/
 *   merged/conflicted
 *
 * @example
 * ```ts
 * const result = mergeTS(template, existing, "existing");
 * // result.output   — merged file content
 * // result.items    — per-block report (inject/keep/merged/conflict)
 * ```
 */
export function mergeTS(
  templateSrc: string,
  existingSrc: string,
  conflictStrategy: ConflictStrategy = "existing",
): MergeResult {
  const tBlocks = extractBlocks(templateSrc);
  const eBlocks = extractBlocks(existingSrc);

  const eMap = new Map(eBlocks.map((b) => [b.key, b]));
  const processedKeys = new Set<string>();
  const items: MergeReportItem[] = [];

  const imports: MergeBlock[] = [];
  const body: MergeBlock[] = [];

  for (const tBlock of tBlocks) {
    const eBlock = eMap.get(tBlock.key);

    if (!eBlock) {
      const target = tBlock.kind === "import" ? imports : body;
      target.push(tBlock);
      items.push({ action: "inject", key: tBlock.key });
      continue;
    }

    processedKeys.add(tBlock.key);

    if (areIdentical(tBlock, eBlock)) {
      const target = tBlock.kind === "import" ? imports : body;
      target.push(eBlock);
      items.push({ action: "skip", key: tBlock.key });
      continue;
    }

    if (tBlock.kind === "import") {
      const mergedRaw = mergeImports(
        tBlock.matchText ?? tBlock.raw,
        eBlock.matchText ?? eBlock.raw,
      );
      // Re-attach eBlock's own leading gap (comments/blank lines glued in
      // by extractBlocks) so merging an import doesn't drop a comment
      // sitting right above it.
      const eGap = eBlock.matchText
        ? eBlock.raw.slice(0, eBlock.raw.length - eBlock.matchText.length)
        : "";
      imports.push({ ...eBlock, raw: eGap + mergedRaw });
      items.push({ action: "skip", key: tBlock.key });
      continue;
    }

    if (tBlock.kind === "export-default") {
      const tName = extractExportedIdentifier(tBlock.matchText ?? tBlock.raw);
      const eName = extractExportedIdentifier(eBlock.matchText ?? eBlock.raw);

      if (tName && eName && tName === eName) {
        body.push(eBlock);
        items.push({ action: "skip", key: tBlock.key });
        continue;
      }
      // Different identifiers → fall through to conflict
    }

    if (tBlock.kind === "variable") {
      const tObj = extractObjectFromBlock(tBlock.matchText ?? tBlock.raw);
      const eObj = extractObjectFromBlock(eBlock.matchText ?? eBlock.raw);

      if (tObj && eObj) {
        const deepResult = tryDeepMerge(tObj, eObj);

        if (deepResult) {
          const ePrefix = eBlock.raw.slice(0, eBlock.raw.indexOf(eObj));
          const eSuffix = eBlock.raw.slice(
            eBlock.raw.indexOf(eObj) + eObj.length,
          );
          const newRaw = ePrefix + deepResult.output + eSuffix;

          body.push({ ...eBlock, raw: newRaw });
          items.push({
            action: "merged",
            key: tBlock.key,
            fields: [
              ...deepResult.injectedKeys.map((k) => ({
                action: "inject" as const,
                name: k,
              })),
              ...deepResult.keptKeys.map((k) => ({
                action: "keep" as const,
                name: k,
              })),
              ...deepResult.conflictKeys.map((k) => ({
                action: "conflict" as const,
                name: k,
              })),
            ],
          });
          continue;
        }
      }
    }

    const winner = conflictStrategy === "template" ? tBlock : eBlock;
    body.push(winner);
    items.push({
      action: "conflict",
      key: tBlock.key,
      templateSnippet: tBlock.raw.split("\n")[0].trim().slice(0, 50),
      existingSnippet: eBlock.raw.split("\n")[0].trim().slice(0, 50),
    });
  }

  for (const eBlock of eBlocks) {
    if (!processedKeys.has(eBlock.key)) {
      const target = eBlock.kind === "import" ? imports : body;
      target.push(eBlock);
      items.push({ action: "keep", key: eBlock.key });
    }
  }

  const allParts = [...imports, ...body];
  const output =
    squashBlankLines(allParts.map((p) => p.raw).join("\n\n")).trim() + "\n";

  return { output, items };
}

/**
 * Apply targeted patches to a file content.
 */
export function applyPatches(
  content: string,
  patches: FilePatch[],
  fileType: "ts" | "prisma",
): string {
  let result = content;

  for (const patch of patches) {
    if (fileType === "prisma") {
      result = applyPrismaPatch(result, patch);
    } else if (fileType === "ts") {
      if (patch.template) {
        result = mergeTS(patch.template, result, "existing").output;
      }
    }
  }

  return result;
}

function applyPrismaPatch(content: string, patch: FilePatch): string {
  const block = extractBlock(content, patch.type, patch.name);

  if (!block) {
    if (patch.template) {
      return content.trimEnd() + "\n\n" + patch.template;
    }
    return content;
  }

  let updated = block;

  if (patch.removeFields && patch.removeFields.length > 0) {
    updated = removeFieldsFromBlock(updated, patch.removeFields);
  }

  if (patch.template) {
    updated = patch.template;
  }

  return content.replace(block, updated);
}

function removeFieldsFromBlock(block: string, fields: string[]): string {
  const lines = block.split("\n");
  const fieldSet = new Set(fields);

  const filtered = lines.filter((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed === "{" || trimmed === "}") return true;
    const nameMatch = trimmed.match(/^(\w+)\s/);
    return !nameMatch || !fieldSet.has(nameMatch[1]);
  });

  return filtered.join("\n");
}

function extractBlock(
  content: string,
  type: string,
  name: string,
): string | null {
  // Escape name to prevent regex injection — a name containing regex
  // metacharacters (e.g. "*") would otherwise create a broken or
  // catastrophic backtracking pattern.
  const safeName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const startRegex = new RegExp(`${type}\\s+${safeName}\\s*\\{`);
  const match = startRegex.exec(content);
  if (!match) return null;

  const startIndex = match.index;
  let depth = 0;
  let endIndex = startIndex;

  for (let i = startIndex; i < content.length; i++) {
    if (content[i] === "{") depth++;
    if (content[i] === "}") {
      depth--;
      if (depth === 0) {
        endIndex = i + 1;
        break;
      }
    }
  }

  return content.slice(startIndex, endIndex);
}

function areIdentical(a: MergeBlock, b: MergeBlock): boolean {
  return normalizeWhitespace(a.matchText ?? a.raw) === normalizeWhitespace(b.matchText ?? b.raw);
}

/**
 * One shared in-memory Project for all block-level AST probes below.
 *
 * Creating and discarding a whole Project per call (the old behavior) was
 * the single most expensive part of mergeTS: ts-morph wires up its
 * compiler host, lib file shims and language service on construction,
 * even with useInMemoryFileSystem: true. The compiler host reference was
 * also never released on old ts-morph versions, so each discarded Project
 * leaked. A module-level singleton reused for every probe makes repeated
 * merges (auth config + auth client + postcss config in the same run) O(1)
 * on setup cost and keeps memory flat.
 *
 * Every probe writes to the same virtual file with `overwrite: true`, so
 * runs are isolated from each other as long as they stay sequential — the
 * case today (mergeTS is synchronous and single-threaded).
 */
let probeProject: Project | null = null;

function getProbeProject(): Project {
  if (!probeProject) {
    probeProject = new Project({ useInMemoryFileSystem: true });
  }
  return probeProject;
}

function parseBlock(raw: string) {
  return getProbeProject().createSourceFile("__probe__.ts", raw, {
    overwrite: true,
  });
}

function extractObjectFromBlock(raw: string): string | null {
  try {
    const sourceFile = parseBlock(raw);
    const objectLiteral = sourceFile.getDescendantsOfKind(
      SyntaxKind.ObjectLiteralExpression,
    )[0];
    return objectLiteral?.getText() ?? null;
  } catch {
    return null;
  }
}

/**
 * Extract the identifier name from an `export default <identifier>;` statement.
 * Returns null if the export default is not a simple identifier reference.
 */
function extractExportedIdentifier(raw: string): string | null {
  try {
    const sourceFile = parseBlock(raw);
    const exportAssignment = sourceFile.getExportAssignments()[0];
    const expr = exportAssignment?.getExpression();
    return expr && expr.getKind() === SyntaxKind.Identifier
      ? expr.getText()
      : null;
  } catch {
    return null;
  }
}

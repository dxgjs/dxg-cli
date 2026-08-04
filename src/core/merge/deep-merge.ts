// Deep merge for JS/TS object literals
// Recursively merges objects, sub-objects, arrays, and primitives
// Respects user values (keeps existing unless strategy says otherwise)

import type { MergeStrategies } from "./types";
import { DEFAULT_STRATEGIES } from "./types";
import {
  parseObjectEntries,
  reconstructObject,
  type ObjEntry,
  type ObjValue,
  type MergedEntry,
} from "./object-parser";
import {
  getLeadingWhitespace,
  normalizeWhitespace,
  trimQuotes,
} from "./text-utils";

export interface DeepMergeResult {
  output: string;
  hadConflict: boolean;
  injectedKeys: string[];
  keptKeys: string[];
  conflictKeys: string[];
}

/**
 * Attempt a deep merge between two JS/TS object literal strings.
 * Returns null if either input is not a parseable object.
 */
export function tryDeepMerge(
  templateObj: string,
  existingObj: string,
  strategies: MergeStrategies = DEFAULT_STRATEGIES,
): DeepMergeResult | null {
  const tEntries = parseObjectEntries(templateObj);
  const eEntries = parseObjectEntries(existingObj);

  if (tEntries.length === 0 && eEntries.length === 0) return null;

  const { merged, injectedKeys, keptKeys, conflictKeys } = mergeEntriesDeep(
    tEntries,
    eEntries,
    strategies,
  );

  const reconstructed = reconstructObject(
    merged,
    detectBaseIndent(existingObj),
    detectInnerIndent(existingObj),
  );

  return {
    output: reconstructed,
    hadConflict: conflictKeys.length > 0,
    injectedKeys,
    keptKeys,
    conflictKeys,
  };
}

// ═══════════════════════════════════════════
// Merge logic
// ═══════════════════════════════════════════

function mergeEntriesDeep(
  template: ObjEntry[],
  existing: ObjEntry[],
  strategies: MergeStrategies,
): {
  merged: MergedEntry[];
  injectedKeys: string[];
  keptKeys: string[];
  conflictKeys: string[];
} {
  const existingMap = new Map(existing.map((e) => [e.key, e]));
  const processedKeys = new Set<string>();
  const merged: MergedEntry[] = [];
  const injectedKeys: string[] = [];
  const keptKeys: string[] = [];
  const conflictKeys: string[] = [];

  for (const tEntry of template) {
    const eEntry = existingMap.get(tEntry.key);

    if (!eEntry) {
      // Template-only → inject
      merged.push({ ...tEntry, action: "inject" });
      injectedKeys.push(tEntry.key);
      continue;
    }

    processedKeys.add(tEntry.key);

    // Identical → skip
    if (areValuesIdentical(tEntry.value, eEntry.value)) {
      merged.push({ ...eEntry, action: "skip" });
      continue;
    }

    // If template is an expression (complex object) and existing is a simple object,
    // inject the template version (it's more complete)
    if (
      tEntry.value.kind === "expression" &&
      eEntry.value.kind === "object" &&
      tEntry.value.raw.startsWith("{")
    ) {
      merged.push({ ...tEntry, action: "inject" });
      injectedKeys.push(tEntry.key);
      continue;
    }

    // Both are objects → recurse
    if (
      tEntry.value.kind === "object" &&
      eEntry.value.kind === "object" &&
      strategies.objects === "merge"
    ) {
      const childResult = mergeEntriesDeep(
        tEntry.value.entries ?? [],
        eEntry.value.entries ?? [],
        strategies,
      );

      merged.push({
        ...eEntry,
        value: {
          kind: "object",
          raw: eEntry.value.raw,
          entries: childResult.merged,
        },
        action: childResult.injectedKeys.length > 0 ? "merged" : "skip",
      });

      injectedKeys.push(
        ...childResult.injectedKeys.map((k) => `${tEntry.key}.${k}`),
      );
      keptKeys.push(...childResult.keptKeys.map((k) => `${tEntry.key}.${k}`));
      conflictKeys.push(
        ...childResult.conflictKeys.map((k) => `${tEntry.key}.${k}`),
      );
      continue;
    }

    // Arrays → union or keep
    if (
      tEntry.value.kind === "array" &&
      eEntry.value.kind === "array" &&
      strategies.arrays === "union"
    ) {
      const unioned = unionArrays(tEntry.value, eEntry.value);
      merged.push({
        ...eEntry,
        value: { kind: "array", raw: unioned },
        action: "skip",
      });
      continue;
    }

    // Literals → keep existing (user value wins)
    if (strategies.literals === "keep") {
      merged.push({ ...eEntry, action: "skip" });
      continue;
    }

    // Fallback → conflict
    merged.push({ ...eEntry, action: "conflict" });
    conflictKeys.push(tEntry.key);
  }

  // Existing-only entries → keep
  for (const eEntry of existing) {
    if (!processedKeys.has(eEntry.key)) {
      merged.push({ ...eEntry, action: "keep" });
      keptKeys.push(eEntry.key);
    }
  }

  return { merged, injectedKeys, keptKeys, conflictKeys };
}

// ═══════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════

function areValuesIdentical(a: ObjValue, b: ObjValue): boolean {
  return normalizeWhitespace(a.raw) === normalizeWhitespace(b.raw);
}

function unionArrays(a: ObjValue, b: ObjValue): string {
  const aItems = parseArrayItems(a.raw);
  const bItems = parseArrayItems(b.raw);
  const unioned = [...new Set([...bItems, ...aItems])];
  return `[${unioned.join(", ")}]`;
}

function parseArrayItems(raw: string): string[] {
  const inner = raw.slice(1, -1).trim();
  if (!inner) return [];
  return inner.split(",").map((s) => trimQuotes(s.trim()));
}

function detectBaseIndent(objRaw: string): string {
  const lines = objRaw.split("\n");
  const closingLine = lines[lines.length - 1] ?? "";
  return getLeadingWhitespace(closingLine);
}

function detectInnerIndent(objRaw: string): string {
  const lines = objRaw.split("\n");
  for (let i = 1; i < lines.length; i++) {
    const indent = getLeadingWhitespace(lines[i]);
    if (indent.length > 0 && indent.length < lines[i].length) return indent;
  }
  return "  ";
}

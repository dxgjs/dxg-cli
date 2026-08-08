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
  // Merge provided strategies with defaults to ensure all strategy properties are defined
  const mergedStrategies: MergeStrategies = {
    ...DEFAULT_STRATEGIES,
    ...strategies,
  };

  const tEntries = parseObjectEntries(templateObj);
  const eEntries = parseObjectEntries(existingObj);

  if (tEntries.length === 0 && eEntries.length === 0) return null;

  const { merged, injectedKeys, keptKeys, conflictKeys } = mergeEntriesDeep(
    tEntries,
    eEntries,
    mergedStrategies,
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
  const templateMap = new Map(template.map((t) => [t.key, t]));
  const processedKeys = new Set<string>();
  const merged: MergedEntry[] = [];
  const injectedKeys: string[] = [];
  const keptKeys: string[] = [];
  const conflictKeys: string[] = [];

  // Walk the EXISTING object's own entries first, in their own original
  // order, and decide each one's fate against the template. This is the
  // opposite of the previous template-first walk, which silently
  // reordered the user's properties to match the template's key order —
  // safe for two disjoint objects, but for one containing a spread
  // (`{ ...base, session: {...} }`) reordering can flip override
  // semantics: a field meant to win over the spread can end up placed
  // before it instead. Keeping the existing order as the skeleton and
  // only appending brand-new template-only keys at the end preserves
  // whatever precedence the user already had.
  for (const eEntry of existing) {
    processedKeys.add(eEntry.key);
    const tEntry = templateMap.get(eEntry.key);

    if (eEntry.isSpread) {
      // A spread's RHS is only known at runtime — we can't safely decide
      // it "conflicts" with anything textually. Always keep the user's
      // spread as-is; if the template has the exact same spread source
      // (same key = same position) treat it as an intentional match and
      // still just keep the existing text (no override info to inject).
      merged.push({ ...eEntry, action: "skip" });
      continue;
    }

    if (!tEntry) {
      merged.push({ ...eEntry, action: "keep" });
      keptKeys.push(eEntry.key);
      continue;
    }

    // Identical → skip
    if (areValuesIdentical(tEntry.value, eEntry.value)) {
      merged.push({ ...eEntry, action: "skip" });
      keptKeys.push(eEntry.key);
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

      const hadChanges = childResult.injectedKeys.length > 0 ||
                     childResult.keptKeys.length > 0 ||
                     childResult.conflictKeys.length > 0;

      merged.push({
        ...eEntry,
        value: {
          kind: "object",
          raw: eEntry.value.raw,
          entries: childResult.merged,
        },
        action: childResult.injectedKeys.length > 0 || childResult.conflictKeys.length > 0 ? "merged" : "skip",
      });

      // Track what happened at the parent level based on child results
      if (childResult.injectedKeys.length > 0) {
        injectedKeys.push(tEntry.key);
      } else if (childResult.conflictKeys.length > 0) {
        conflictKeys.push(tEntry.key);
      } else {
        // No injected or conflict keys in child, consider parent as kept
        keptKeys.push(tEntry.key);
      }

      // Also keep track of the specific nested keys for detailed reporting
      injectedKeys.push(...childResult.injectedKeys.map((k) => `${tEntry.key}.${k}`));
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
      keptKeys.push(eEntry.key);
      continue;
    }

    // Fallback → conflict
    merged.push({ ...eEntry, action: "conflict" });
    conflictKeys.push(tEntry.key);
  }

  // Template-only entries → append at the end (new keys, nothing of the
  // user's to reorder around).
  for (const tEntry of template) {
    if (!processedKeys.has(tEntry.key)) {
      merged.push({ ...tEntry, action: "inject" });
      injectedKeys.push(tEntry.key);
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
  const unioned = [...new Set([...aItems, ...bItems])];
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

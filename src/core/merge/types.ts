// Merge engine types

import type { Node } from "ts-morph";

export interface MergeBlock {
  kind: string;
  name: string;
  key: string;
  raw: string;
  /**
   * The block's own text, excluding any leading gap (blank lines/comments
   * between the previous statement and this one) that `raw` absorbs to
   * guarantee lossless reconstruction — see extractor.ts. Used for
   * identical/conflict comparisons so incidental surrounding whitespace or
   * comments don't cause two structurally-identical statements to be
   * reported as differing. Falls back to `raw` when absent.
   */
  matchText?: string;
  node?: Node;
  fields?: MergeField[];
}

export interface MergeField {
  name: string;
  raw: string;
  isDirective?: boolean;
}

export interface MergeDiff {
  missing: string[];
  conflicts: string[];
  identical: string[];
  /** Items that were partially merged (exist in both but were enriched) */
  enriched?: string[];
}

export interface MergeResult {
  output: string;
  items: MergeReportItem[];
}

export interface MergeReportItem {
  action: "inject" | "skip" | "keep" | "conflict" | "merged";
  key: string;
  fields?: { action: string; name: string }[];
  templateSnippet?: string;
  existingSnippet?: string;
}

export type ConflictStrategy = "template" | "existing";
export type MergeAction = "merge" | "replace" | "keep";

export interface MergeStrategies {
  objects: "merge" | "replace" | "keep";
  arrays: "union" | "replace" | "keep" | "append";
  literals: "keep" | "replace";
}

export interface MergePolicy {
  allowReplace: boolean;
  allowDiff: boolean;
}

export interface FilePatch {
  type: string;
  name: string;
  template?: string;
  removeFields?: string[];
  addFields?: Record<string, string>;
}

export const DEFAULT_STRATEGIES: MergeStrategies = {
  objects: "merge",
  arrays: "union",
  literals: "keep",
};

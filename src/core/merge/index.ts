// Merge engine — Public API

export { mergeTS, applyPatches } from "./engine";
export { mergePrisma } from "./prisma/merger";
export { promptMerge } from "./prompt";
export { showDiff } from "./diff";
export { tryDeepMerge } from "./deep-merge";
export { extractBlocks } from "./extractor";
export { mergeImports } from "./import-merger";
export { DEFAULT_STRATEGIES } from "./types";

export type {
  MergeBlock,
  MergeField,
  MergeDiff,
  MergeResult,
  MergeReportItem,
  ConflictStrategy,
  MergeAction,
  MergeStrategies,
  MergePolicy,
  FilePatch,
} from "./types";

export type { DeepMergeResult } from "./deep-merge";

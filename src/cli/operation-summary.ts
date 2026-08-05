// Operation summary rendering for CLI commands.
//
// Split into a pure `summarizeOperations` (which decides what to show, and is
// trivially unit-testable) and a thin `printOperationSummary` that renders the
// result through the terminal. The out-of-scope skip filter lives in the pure
// function so tests can assert suppression without capturing terminal output.
import { terminal } from "../core/terminal";
import type { ProjectContext, PipelineOperation } from "../core/context/types";

interface SummaryItem {
  description: string;
  stepName?: string;
}

interface SummaryGroup {
  type: PipelineOperation["type"];
  countLabel: string;
  icon: string;
  items: SummaryItem[];
}

export interface OperationSummary {
  /** True when per-line detail should be printed (verbose or force runs). */
  showDetail: boolean;
  /** True when more than one step contributed, so lines get a [step] prefix. */
  showStepNames: boolean;
  /** Only groups that have at least one visible operation, in display order. */
  groups: SummaryGroup[];
}

const GROUP_ORDER: PipelineOperation["type"][] = [
  "create",
  "regenerate",
  "modify",
  "install",
  "skip",
  "error",
];

const LABELS: Record<
  PipelineOperation["type"],
  { icon: string; countLabel: string }
> = {
  create: { icon: "✔", countLabel: "Created" },
  regenerate: { icon: "↻", countLabel: "Regenerated" },
  modify: { icon: "●", countLabel: "Modified" },
  install: { icon: "↓", countLabel: "Installed" },
  skip: { icon: "○", countLabel: "Skipped" },
  error: { icon: "✖", countLabel: "Errors" },
};

/**
 * Out-of-scope skips (a base precondition already satisfied by a parent
 * command, only checked because a sub-flag run had to) are noise the user
 * can't act on — they never enter the summary, so they vanish from both the
 * count line and the detail lines, keeping the summary honest. Verified
 * self-heal skips and user-declined skips still appear.
 */
function isSuppressed(op: PipelineOperation): boolean {
  return op.type === "skip" && op.skipReason === "out-of-scope";
}

/** Build the structured summary from a context's operations (pure). */
export function summarizeOperations(context: ProjectContext): OperationSummary {
  // context.verbose is the single source of truth the rest of the pipeline
  // (reporter, runner) already reads from — re-reading program.opts().verbose
  // here risked drifting out of sync with it. Detail is also always shown for
  // --force runs: --force is the one mode where files get overwritten, so it's
  // the moment a user most needs to see exactly what happened, not just a count.
  const showDetail = context.verbose || context.force;

  const byType: Record<string, SummaryItem[]> = {};
  const distinctStepNames = new Set<string>();

  for (const op of context.operations) {
    if (isSuppressed(op)) continue;
    (byType[op.type] ??= []).push({
      description: op.description,
      stepName: op.stepName,
    });
    if (op.stepName) distinctStepNames.add(op.stepName);
  }

  // Only worth labeling operations by step when more than one step actually
  // contributed to this run — for a single-step command every line would
  // carry the same redundant prefix.
  const showStepNames = distinctStepNames.size > 1;

  const groups: SummaryGroup[] = [];
  for (const type of GROUP_ORDER) {
    const items = byType[type];
    if (!items || items.length === 0) continue;
    groups.push({
      type,
      countLabel: LABELS[type].countLabel,
      icon: LABELS[type].icon,
      items,
    });
  }

  return { showDetail, showStepNames, groups };
}

/** Print the operation summary through the terminal (verbose channel). */
export function printOperationSummary(context: ProjectContext): void {
  if (context.operations.length === 0) return;

  const summary = summarizeOperations(context);
  if (summary.groups.length === 0) return;

  terminal.verbose("Operation summary:");

  for (const group of summary.groups) {
    terminal.verbose(`${group.countLabel}: ${group.items.length}`);
    if (!summary.showDetail) continue;
    for (const item of group.items) {
      const prefix =
        summary.showStepNames && item.stepName ? `[${item.stepName}] ` : "";
      terminal.verbose(`${group.icon} ${prefix}${item.description}`);
    }
  }
}

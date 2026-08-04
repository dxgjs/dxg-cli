// Merge prompt
// User interaction for conflict resolution via @clack/prompts

import { select, isCancel } from "@clack/prompts";
import type { ProjectContext } from "../context/types";
import type { MergeDiff, MergeAction, MergePolicy } from "./types";
import { showDiff } from "./diff";
import { CliError, UserCancelledError } from "../errors";
import { displayPath } from "../terminal";
import { terminal } from "../terminal";

const DEFAULT_POLICY: MergePolicy = {
  allowReplace: true,
  allowDiff: true,
};

export async function promptMerge(
  filePath: string,
  diff: MergeDiff,
  context: ProjectContext,
  templateContent?: string,
  existingContent?: string,
  policy: MergePolicy = DEFAULT_POLICY,
): Promise<MergeAction> {
  if (context.force) return "replace";
  if (context.yes) return "merge";

  if (existingContent !== undefined && existingContent.trim().length === 0) {
    return "replace";
  }

  if (context.noInteractive) {
    throw new CliError(
      `${displayPath(filePath)} already exists and differs from the template.\n` +
        "  Re-run with --yes to merge automatically, or --force to replace it.",
      { code: "CONFIRMATION_REQUIRED" },
    );
  }

  const hasMissing = diff.missing.length > 0;
  const hasEnriched = diff.enriched && diff.enriched.length > 0;
  const hasConflicts = diff.conflicts.length > 0;
  const hasAnything = hasMissing || hasEnriched || hasConflicts;

  terminal.warning(`${displayPath(filePath)} differs from the template.`);

  if (hasMissing) {
    terminal.verbose("Missing:");
    terminal.list(diff.missing, 2);
  }

  if (hasEnriched) {
    terminal.info("Will be enriched (partial merge):");
    terminal.list(diff.enriched!, 2);
  }

  if (hasConflicts) {
    terminal.warning("Only in your file:");
    terminal.list(diff.conflicts, 2);
  }

  if (!hasAnything) {
    return "keep";
  }

  const options: { value: MergeAction | "diff"; label: string; hint?: string }[] =
    [
      {
        value: "merge",
        label: "Merge (add missing parts only)",
        hint: hasMissing || hasEnriched ? "recommended" : undefined,
      },
    ];

  if (policy.allowReplace) {
    options.push({ value: "replace", label: "Replace entirely" });
  }

  options.push({ value: "keep", label: "Keep existing" });

  if (policy.allowDiff && templateContent && existingContent) {
    options.push({ value: "diff", label: "Show differences" });
  }

  const result = await select<MergeAction | "diff">({
    message: "What would you like to do?",
    options,
  });

  if (isCancel(result)) {
    throw new UserCancelledError();
  }

  if (result === "diff" && templateContent && existingContent) {
    showDiff(existingContent, templateContent);
    return promptMerge(
      filePath,
      diff,
      context,
      templateContent,
      existingContent,
      policy,
    );
  }

  return result as MergeAction;
}

// runTasks — the single loop that drives a list of GeneratorTasks and is the
// ONE place that classifies a "satisfied" precondition skip as out-of-scope
// (hidden) vs verified/self-heal (shown).
//
// For each task:
//   1. call guard(detection) — it may throw CliError for a missing precondition
//   2. on { satisfied }: record ONE skip, classified by the task's role
//   3. on "run": call apply(). Any skip the apply itself records (e.g. a merge
//      that turned out to be a no-op) inherits the same role-based scope, so a
//      precondition task never leaks a base skip into a sub-flag summary.
//
// Role → skipReason (the matrix run-tasks.test.ts freezes):
//   precondition + satisfied → "out-of-scope" (hidden)
//   primary      + satisfied → "verified"     (shown, honest self-heal)
// This reuses withSkipScope so the decision lives in exactly one place, the
// same way writeTrackedFile centralizes create/regenerate/modify.

import { recordOperation, withSkipScope } from "../context/builder";
import type { PipelineOperation } from "../context/types";
import type { GeneratorTask, TaskContext, TaskResult } from "./types";

function skipReasonFor(
  role: GeneratorTask["role"],
): PipelineOperation["skipReason"] {
  return role === "precondition" ? "out-of-scope" : "verified";
}

/**
 * Runs `tasks` in order against a single `detection` snapshot (detection is
 * injected once by the caller, never re-run per task). Returns one TaskResult
 * per task, in order.
 */
export async function runTasks<D>(
  tasks: Array<GeneratorTask<D>>,
  detection: D,
  tc: TaskContext,
): Promise<TaskResult[]> {
  const results: TaskResult[] = [];

  for (const task of tasks) {
    const reason = skipReasonFor(task.role);
    const result = await withSkipScope(tc.ctx, reason, async () => {
      const verdict = task.guard(detection, tc);

      if (verdict !== "run") {
        recordOperation(tc.ctx, {
          type: "skip",
          description: verdict.satisfied,
        });
        return {
          status: task.role === "precondition" ? "out-of-scope" : "verified",
          messages: [],
        } satisfies TaskResult;
      }

      return task.apply(detection, tc);
    });

    results.push(result);
  }

  return results;
}

// GeneratorTask — the single shape every generator step now takes.
//
// Before this abstraction the four generators (auth, database, tailwind, ui)
// each expressed "detect → apply → report" differently: return types ranged
// over void / string | null / string[] / boolean / InstallResult, and skip
// reporting followed no shared rule. A task is plain data — { name, role?,
// guard, apply } — and the shared behavior (template rendering, tracked
// writes) lives in free functions the `apply` closures call, so there is no
// inheritance hierarchy to join and no per-handler copy-paste.
//
// The runner (`runTasks`) is the ONE place that turns a "satisfied" precondition
// into a recorded skip and decides whether that skip is out-of-scope (hidden)
// or verified/self-heal (shown) — mirroring how `writeTrackedFile` is the one
// place that decides create vs regenerate vs modify.

import type { ProjectContext } from "../context/types";
import type { StepReporter } from "../pipeline/reporter";

export type TaskStatus =
  | "applied" // work done (writes / installs)
  | "verified" // already in the desired state; self-heal confirmed (skip SHOWN)
  | "out-of-scope" // precondition already met by the parent command (skip HIDDEN)
  | "declined" // the user chose to keep the existing file
  | "skipped-dry-run";

export interface TaskResult {
  status: TaskStatus;
  /** Human-readable lines for --verbose output and repair summaries. */
  messages: string[];
}

export interface TaskContext {
  ctx: ProjectContext;
  reporter: StepReporter;
}

/**
 * A guard's verdict. `"run"` means the task has work to do — call `apply`.
 * `{ satisfied }` means the precondition is already met; the runner records
 * the skip centrally (its description is `satisfied`) and never calls `apply`.
 * A guard MAY throw `CliError` when a required precondition is missing on a
 * sub-flag run (e.g. "Run `dxg add database` first").
 */
export type GuardVerdict = "run" | { satisfied: string };

export interface GeneratorTask<D = unknown> {
  /** Stable identifier for logs and the role→skipReason matrix. */
  name: string;
  /**
   * "primary" (default) — the task's own skips stay visible (self-heal).
   * "precondition" — base setup a parent command owns; on a sub-flag run its
   * skips are recorded out-of-scope (hidden from the summary and --json).
   */
  role?: "primary" | "precondition";
  guard(detection: D, tc: TaskContext): GuardVerdict;
  apply(detection: D, tc: TaskContext): Promise<TaskResult>;
}

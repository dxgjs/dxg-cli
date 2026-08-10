// Project context types
// The context is the central data structure passed through the entire pipeline

import type { ValidatedDxgConfig } from "../../config/schema";
import type { Result } from "../result";

/**
 * Detected framework information
 */
export interface FrameworkInfo {
  name: string;
  version?: string;
  configFiles: string[];
  srcDir: string;
  isTypeScript: boolean;
  /** Next.js router type: "app" if app/ directory exists, "pages" if only pages/ exists */
  router: "app" | "pages" | "unknown";
}

/**
 * Package manager information
 */
export interface PackageManagerInfo {
  name: "npm" | "pnpm" | "yarn" | "bun";
}

/**
 * Complete project context built during the detection phase
 */
export interface ProjectContext {
  /** Absolute path to the project root */
  rootPath: string;

  /** Merged and validated configuration */
  config: ValidatedDxgConfig;

  /** Detected framework (null if not detected yet) */
  framework: FrameworkInfo | null;

  /** Detected language configuration */
  language: "typescript" | "javascript";

  /** Detected package manager */
  packageManager: PackageManagerInfo;

  /** Installed dependencies from package.json */
  dependencies: Record<string, string>;

  /** Dev dependencies from package.json */
  devDependencies: Record<string, string>;

  /** Execution mode */
  mode: "live" | "dry-run";

  /** Accumulated operations for reporting */
  operations: PipelineOperation[];

  /**
   * Name of the pipeline step currently executing, set by
   * `core/pipeline/runner.ts` around each `step.execute()` call and
   * cleared afterwards. `recordOperation` reads this to automatically
   * tag every operation with the step that produced it (see
   * `PipelineOperation.stepName`), without every generator needing to
   * pass its own step name down manually.
   *
   * This is pipeline-runner bookkeeping, not part of the project
   * snapshot — callers outside of `runner.ts` should not set it.
   */
  _currentStepName?: string;

  /**
   * When set, every `skip` operation recorded via `recordOperation` that
   * doesn't already carry an explicit `skipReason` is stamped with this
   * value. Used to mark a *window* of work as out-of-scope: a sub-flag run
   * (e.g. `add database --seed`) wraps its base-precondition calls in this
   * scope so the base skips they emit — including skips bubbling up from
   * shared helpers like `installDependencies` — are suppressed from the
   * summary, while the flag's own work (recorded outside the scope) stays
   * visible. Managed by `withSkipScope`; callers should not set it directly.
   */
  _skipScope?: PipelineOperation["skipReason"];

  /** Force overwrite mode */
  force: boolean;

  /** Suppress progress output */
  silent: boolean;

  /** Show detailed step-by-step narrative (gates StepReporter.note calls) */
  verbose: boolean;

  /** Automatically accept safe interactive prompts (CI-friendly). */
  yes: boolean;

  /**
   * Never prompt. When a decision genuinely requires the user and no
   * `--yes`/`--force` resolves it, fail with a clear error instead of
   * asking. Complements `--yes` (which answers prompts affirmatively);
   * this one refuses to assume any answer. Intended for CI and scripts
   * where a hanging prompt would stall the pipeline.
   */
  noInteractive: boolean;

  /** Flag to indicate JSON emission has occurred (to prevent duplicate emission) */
  _jsonEmitted?: boolean;

  /** Stores the Result from command execution for backward compatibility and JSON output */
  _commandResult?: Result;
}

/**
 * Represents a single operation performed during pipeline execution
 *
 * `create`     — the file did not exist before and was written for the
 *                first time.
 * `regenerate` — the file already existed and was fully rewritten under
 *                `--force` (a deliberate, user-requested overwrite).
 * `modify`     — the file already existed and was partially updated
 *                (merge, or a targeted repair of a missing piece) without
 *                `--force`.
 * `install`    — a package was installed.
 * `skip`       — nothing was done because the target was already in the
 *                desired state, or the user declined an action.
 * `error`      — a step failed.
 *
 * `create` vs `regenerate` vs `modify` is decided by whether the target
 * existed on disk *before* the write — see `core/fs/write-tracked-file.ts`,
 * the single place that should ever make this decision. Generators should
 * not call `recordOperation` with these three types directly; go through
 * `writeTrackedFile` instead so the distinction stays accurate everywhere.
 */
export interface PipelineOperation {
  type: "create" | "regenerate" | "modify" | "install" | "skip" | "error";
  description: string;
  filePath?: string;
  error?: Error;
  /**
   * Which pipeline step produced this operation (e.g. "install-auth",
   * "install-database"). Filled in automatically by `recordOperation`
   * from `context._currentStepName` — individual call sites don't set
   * this themselves. Undefined for operations recorded outside of a
   * pipeline step (rare; e.g. ad hoc component installs triggered
   * directly from a CLI command action).
   */
  stepName?: string;
  /**
   * Only meaningful when `type === "skip"`. Classifies *why* nothing was
   * done, which decides whether the skip is surfaced to the user:
   *
   * - `"verified"`     — a self-heal run confirmed an existing piece is
   *                      already in the desired state. SHOWN: the user ran
   *                      the command to check/repair, so "already OK" is
   *                      relevant feedback.
   * - `"out-of-scope"` — a base precondition already satisfied by an earlier
   *                      parent command, surfaced only because a sub-flag run
   *                      (e.g. `add database --seed`) had to check it.
   *                      SUPPRESSED from the human summary and the `--json`
   *                      operations array — the user asked only about the
   *                      flag, so base skips are noise.
   * - `"declined"`     — the user chose to keep the existing artifact. SHOWN.
   *
   * Absent on non-skip operations and on legacy skip call sites, which are
   * treated as `"verified"` (i.e. shown) so existing behavior is preserved.
   */
  skipReason?: "verified" | "out-of-scope" | "declined";
}

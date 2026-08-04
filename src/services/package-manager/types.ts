// Package manager service types

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

export interface InstallOptions {
  /** Install as devDependency */
  dev?: boolean;
  /** Working directory */
  cwd: string;
  /** Set to true for interactive/verbose mode. Defaults to false (pipe). */
  interactive?: boolean;
  /**
   * Skip re-detecting the package manager and use this one directly.
   * Pass context.packageManager.name here when available — it was
   * already detected once during the pre-command detection pipeline,
   * so re-running detect() (real fs work: checking for lockfiles, etc.)
   * on every install/execute call is redundant within a single command
   * run. Falls back to detect(cwd) when omitted.
   */
  packageManager?: PackageManager;
}

export interface UninstallOptions {
  /** Working directory */
  cwd: string;
  /** Set to true for interactive/verbose mode. Defaults to false (pipe). */
  interactive?: boolean;
  /** See InstallOptions.packageManager. */
  packageManager?: PackageManager;
}

export interface ExecuteOptions {
  /** Working directory */
  cwd: string;
  /** Prepend --bun flag when using bun (for bunx) */
  preferBun?: boolean;
  /**
   * Run a binary already installed in the project (node_modules/.bin) via
   * the package manager's local runner (pnpm exec / yarn / bunx / npx)
   * instead of a `dlx`/`npx` registry fetch. Use for DXG-installed tools
   * like `tsx`.
   */
  local?: boolean;
  /** Set to true for interactive CLIs (shadcn init). Defaults to false (pipe). */
  interactive?: boolean;
  /** Timeout in milliseconds. undefined = no timeout (the default). Callers opt-in when needed. */
  timeout?: number;
  /** See InstallOptions.packageManager. */
  packageManager?: PackageManager;
}

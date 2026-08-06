// Package manager service
// Abstraction layer over package manager operations
// Uses execa internally — the rest of the app never imports @antfu/ni or execa directly

import type {
  PackageManager,
  InstallOptions,
  UninstallOptions,
  ExecuteOptions,
} from "./types";
import { PackageManagerCommands } from "./commands";
import { terminal } from "../../core/terminal";
import { CliError } from "../../core/errors";

export class PackageManagerService {
  /**
   * Detect the package manager used in the project.
   * Uses @antfu/ni internally, but exposes only the result.
   */
  async detect(cwd: string): Promise<PackageManager> {
    const { detect } = await import("@antfu/ni");

    const result = await detect({
      programmatic: true,
      cwd,
    });

    if (result === "yarn@berry") return "yarn";
    if (result === "pnpm@6") return "pnpm";
    if (result === "bun") return "bun";

    if (result) {
      return result as PackageManager;
    }

    // Fallback to user agent
    const userAgent = process.env.npm_config_user_agent || "";

    if (userAgent.startsWith("yarn")) return "yarn";
    if (userAgent.startsWith("pnpm")) return "pnpm";
    if (userAgent.startsWith("bun")) return "bun";

    return "npm";
  }

  /**
   * Install packages using the detected package manager.
   */
  async install(packages: string[], options: InstallOptions): Promise<void> {
    const pm = options.packageManager ?? (await this.detect(options.cwd));
    const args = this.buildInstallArgs(packages, pm, options.dev);
    terminal.debug("Executing package manager command", args.join(" "));

    const { execa } = await import("execa");
    const stdio = this.resolveStdio(options.interactive);

    try {
      await execa(args[0], args.slice(1), {
        cwd: options.cwd,
        stdio,
      });
    } catch (error) {
      // pnpm v10+ exits with a NON-ZERO code and prints ERR_PNPM_IGNORED_BUILDS
      // when freshly-installed dependencies contain build scripts that haven't
      // been approved (e.g. prisma / @prisma/engines). Crucially, the packages
      // ARE installed correctly at this point — only their postinstall *build*
      // step was skipped for supply-chain safety. Treating this as a hard
      // failure aborts the whole pipeline even though the install succeeded, so
      // we swallow this specific case. Users can opt into running those scripts
      // later with `pnpm approve-builds`.
      if (pm === "pnpm" && this.isIgnoredBuildsError(error)) {
        // Auto-unblock: run `pnpm rebuild -r` so build scripts actually execute
        // (e.g. prisma engines download) without requiring interactive approval.
        await this.rebuildPnpmPackages(options.cwd, options.interactive);
        return;
      }

      throw this.wrapExecError(args, error);
    }
  }

  /**
   * Uninstall packages using the detected package manager.
   */

  async uninstall(
    packages: string[],
    optionsOrCwd: string | UninstallOptions,
  ): Promise<void> {
    const options =
      typeof optionsOrCwd === "string" ? { cwd: optionsOrCwd } : optionsOrCwd;
    const pm = options.packageManager ?? (await this.detect(options.cwd));
    const args = this.buildUninstallArgs(packages, pm);
    terminal.debug("Executing package manager command", args.join(" "));

    const { execa } = await import("execa");
    const stdio = this.resolveStdio(options.interactive);

    try {
      await execa(args[0], args.slice(1), {
        cwd: options.cwd,
        stdio,
      });
    } catch (error) {
      throw this.wrapExecError(args, error);
    }
  }

  /**
   * Execute an external CLI command using the appropriate package runner.
   * For example: shadcn@latest, prisma, tailwindcss.
   * Automatically chooses npx, pnpm dlx, bunx, or yarn dlx.
   *
   * By default, output is piped (silent). Set interactive: true for CLIs
   * that need user input (e.g. shadcn init).
   */
  async execute(command: string[], options: ExecuteOptions): Promise<void> {
    const pm = options.packageManager ?? (await this.detect(options.cwd));
    let args = options.local
      ? this.buildLocalExecuteArgs(command, pm)
      : this.buildExecuteArgs(command, pm);

    // Insert --bun right after bunx for bun
    if (pm === "bun" && options.preferBun) {
      args = ["bunx", "--bun", ...command];
    }
    terminal.debug("Executing external command", args.join(" "));

    const { execa } = await import("execa");
    const stdio = this.resolveStdio(options.interactive);

    try {
      await execa(args[0], args.slice(1), {
        cwd: options.cwd,
        stdio,
        timeout: options.timeout, // undefined = no timeout, unless caller opts in
      });
    } catch (error) {
      throw this.wrapExecError(args, error);
    }
  }

  // ═══════════════════════════════════════════════════════
  // Private stdio / error helpers
  // ═══════════════════════════════════════════════════════

  /**
   * Decide how child process output is handled.
   * - DXG_DEBUG=1 always shows raw output, regardless of caller intent —
   *   this is the escape hatch for diagnosing a misbehaving package manager.
   * - Otherwise: "inherit" only for commands that truly need a live TTY
   *   (interactive prompts); everything else is piped and stays silent
   *   unless it fails.
   */
  private resolveStdio(interactive?: boolean): "inherit" | "pipe" {
    if (terminal.isDebug()) return "inherit";
    return interactive ? "inherit" : "pipe";
  }

  /**
   * Detect pnpm's "ignored build scripts" situation.
   *
   * Since pnpm v10, dependencies with lifecycle (build) scripts are NOT run
   * automatically — pnpm blocks them by default for supply-chain safety and
   * exits with a non-zero code carrying the ERR_PNPM_IGNORED_BUILDS marker.
   * The packages themselves are fully installed; only their optional build
   * step was skipped. We inspect both stdout and stderr because pnpm may emit
   * this notice on either stream depending on version/TTY.
   */
  private isIgnoredBuildsError(error: unknown): boolean {
    if (!error || typeof error !== "object") return false;

    const parts = [
      "stderr" in error ? (error as { stderr?: unknown }).stderr : "",
      "stdout" in error ? (error as { stdout?: unknown }).stdout : "",
      "message" in error ? (error as { message?: unknown }).message : "",
    ].map((v) => String(v ?? ""));

    const combined = parts.join("\n");
    return (
      combined.includes("ERR_PNPM_IGNORED_BUILDS") ||
      combined.includes("Ignored build scripts")
    );
  }

  /**
   * Re-run dependency build scripts that pnpm v10+ blocked during install.
   *
   * pnpm blocks lifecycle scripts by default and suggests the INTERACTIVE
   * `pnpm approve-builds` picker — which is unusable from an automated CLI.
   * `pnpm rebuild -r` re-runs those scripts unconditionally (non-interactive),
   * which is exactly what we need for packages whose postinstall is actually
   * required, e.g. `@prisma/engines` downloads the query engine binary there —
   * without it, the later `prisma generate` step fails.
   *
   * It's already scoped to the packages pnpm just installed (pending builds),
   * so it doesn't re-run scripts for the whole tree. Failures here are
   * non-fatal: the dependency is installed, and the error surfaces naturally
   * if a downstream step truly needs the built artifact.
   */
  private async rebuildPnpmPackages(
    cwd: string,
    interactive?: boolean,
  ): Promise<void> {
    const { execa } = await import("execa");
    const stdio = this.resolveStdio(interactive);

    try {
      await execa("pnpm", ["rebuild", "-r"], { cwd, stdio });
    } catch {
      // Swallow: rebuild is best-effort. The packages are installed; if the
      // build output was genuinely required, a later step will surface it.
    }
  }

  /**
   * Wrap a failed execa call into a single readable error.
   * With stdio: "pipe", execa attaches captured output to the thrown
   * error — we surface the last lines of stderr instead of losing them,
   * since the raw stream was never printed to the terminal.
   *
   * Returned as a CliError (kind: environment) so the top-level handler
   * frames it as an expected external failure with a stable code rather
   * than an internal bug. Any secrets in the captured output are redacted
   * at the terminal boundary before display.
   */
  private wrapExecError(args: string[], error: unknown): CliError {
    const message = error instanceof Error ? error.message : String(error);
    const stderr =
      error && typeof error === "object" && "stderr" in error
        ? String((error as { stderr?: unknown }).stderr ?? "").trim()
        : "";

    terminal.debug("External command failure", error);

    // Raw process output is debug-only. Normal output receives a concise
    // reason while the original error remains available through `cause`.
    const detail =
      terminal.isDebug() && stderr && !message.includes(stderr)
        ? `\n${stderr}`
        : "";

    // execa's own error.message already states "Command failed with exit
    // code N: <command>" and often folds stderr in too. Prefixing our own
    // "Command failed: <args> -" on top of that restates the command a
    // second time, producing a confusing doubled-up message like
    // "Command failed: X - Command failed with exit code 1: X". Only add
    // our own prefix when the underlying error doesn't already describe
    // itself this way (e.g. a non-execa error).
    const reason = /^command failed/i.test(message)
      ? `${message}${detail}`
      : `Command failed: ${args.join(" ")} - ${message}${detail}`;

    return new CliError(reason, {
      code: "PACKAGE_MANAGER_FAILED",
      kind: "environment",
      cause: error,
    });
  }

  // ═══════════════════════════════════════════════════════
  // Private command builders
  // ═══════════════════════════════════════════════════════

  private buildInstallArgs(
    packages: string[],
    pm: PackageManager,
    dev?: boolean,
  ): string[] {
    return new PackageManagerCommands(pm).install(packages, dev ?? false);
  }

  private buildUninstallArgs(packages: string[], pm: PackageManager): string[] {
    return new PackageManagerCommands(pm).uninstall(packages);
  }

  public buildExecuteArgs(command: string[], pm: PackageManager): string[] {
    return new PackageManagerCommands(pm).execute(command);
  }

  /**
   * Like buildExecuteArgs, but for a binary already installed in the
   * project (resolves node_modules/.bin instead of a `dlx`/`npx` fetch).
   */
  public buildLocalExecuteArgs(
    command: string[],
    pm: PackageManager,
  ): string[] {
    return new PackageManagerCommands(pm).localExec(command);
  }

  /**
   * Build a command that invokes a package.json script (e.g. "routes:generate").
   * Returns the full runner + script name, e.g. "pnpm run routes:generate" as
   * ["pnpm", "run", "routes:generate"]. Use this when constructing script
   * values that invoke other scripts, like pre-hooks.
   */
  public buildScriptRunnerArgs(
    command: string[],
    pm: PackageManager,
  ): string[] {
    return new PackageManagerCommands(pm).scriptRunner(command);
  }
}

// Centralized command builders for all supported package managers.
// Deduplicates the switch/case logic that used to live in PackageManagerService.
import type { PackageManager } from "./types";

export class PackageManagerCommands {
  constructor(private pm: PackageManager) {}

  install(packages: string[], dev = false): string[] {
    const flag = dev ? this.getDevFlag() : this.getSaveFlag();
    return [this.pm, ...this.getInstallVerb(), ...flag, ...packages].filter(
      (s): s is string => s.length > 0,
    );
  }

  uninstall(packages: string[]): string[] {
    switch (this.pm) {
      case "pnpm":
      case "yarn":
      case "bun":
        return [this.pm, "remove", ...packages];
      default:
        return ["npm", "uninstall", ...packages];
    }
  }

  /**
   * Build a one-off runner command that resolves the package from the
   * registry (or a cache) — pnpm dlx / yarn dlx / bunx / npx. Use this for
   * tools that are NOT a project dependency (e.g. shadcn@latest, auth@latest).
   */
  execute(command: string[]): string[] {
    switch (this.pm) {
      case "pnpm":
        return ["pnpm", "dlx", ...command];
      case "yarn":
        return ["yarn", "dlx", ...command];
      case "bun":
        return ["bunx", ...command];
      default:
        return ["npx", ...command];
    }
  }

  /**
   * Build a command that runs a binary ALREADY installed in the project's
   * node_modules, without a registry round-trip. Use this for tools DXG has
   * added as a dependency (e.g. the `tsx` it installs for route scanning),
   * so the persisted script uses the pinned local version instead of
   * re-resolving `dlx`/`npx` on every dev/build.
   *
   * pnpm/yarn need an explicit local runner (`dlx` never touches node_modules);
   * `npx` and `bunx` already prefer a locally installed binary, so they are
   * left as-is.
   */
  localExec(command: string[]): string[] {
    switch (this.pm) {
      case "pnpm":
        return ["pnpm", "exec", ...command];
      case "yarn":
        // `yarn <bin>` runs the project-local binary in both v1 and berry.
        return ["yarn", ...command];
      case "bun":
        return ["bunx", ...command];
      default:
        return ["npx", ...command];
    }
  }

  /**
   * Returns the script runner prefix for invoking package.json scripts
   * (e.g. "pnpm run", "yarn", "bun run", "npm run"). Use this when
   * constructing script values that invoke other scripts, like pre-hooks.
   */
  scriptRunner(): string {
    switch (this.pm) {
      case "bun":
        return "bun run";
      case "yarn":
        return "yarn";
      case "pnpm":
        return "pnpm run";
      default:
        return "npm run";
    }
  }

  private getInstallVerb(): string[] {
    switch (this.pm) {
      case "pnpm":
      case "yarn":
      case "bun":
        return ["add"];
      default:
        return ["install"];
    }
  }

  private getDevFlag(): string[] {
    switch (this.pm) {
      case "yarn":
      case "bun":
        return ["--dev"];
      default:
        return ["--save-dev"];
    }
  }

  private getSaveFlag(): string[] {
    switch (this.pm) {
      case "npm":
        return ["--save"];
      default:
        return [];
    }
  }
}

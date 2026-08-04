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

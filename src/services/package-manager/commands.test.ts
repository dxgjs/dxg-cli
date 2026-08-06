import { describe, expect, it } from "vitest";
import { PackageManagerCommands } from "./commands";
import type { PackageManager } from "./types";

const cmd = (pm: PackageManager) => new PackageManagerCommands(pm);

describe("PackageManagerCommands.execute (ephemeral runner)", () => {
  it("uses dlx/bunx/npx to resolve a package not installed locally", () => {
    expect(cmd("pnpm").execute(["shadcn@latest", "init"])).toEqual([
      "pnpm",
      "dlx",
      "shadcn@latest",
      "init",
    ]);
    expect(cmd("yarn").execute(["shadcn@latest"])).toEqual([
      "yarn",
      "dlx",
      "shadcn@latest",
    ]);
    expect(cmd("bun").execute(["shadcn@latest"])).toEqual([
      "bunx",
      "shadcn@latest",
    ]);
    expect(cmd("npm").execute(["shadcn@latest"])).toEqual([
      "npx",
      "shadcn@latest",
    ]);
  });
});

describe("PackageManagerCommands.scriptRunner (package.json scripts)", () => {
  it("invokes a named script through the package manager runner", () => {
    expect(cmd("pnpm").scriptRunner(["routes:generate"])).toEqual([
      "pnpm",
      "run",
      "routes:generate",
    ]);
    expect(cmd("yarn").scriptRunner(["routes:generate"])).toEqual([
      "yarn",
      "routes:generate",
    ]);
    expect(cmd("bun").scriptRunner(["routes:generate"])).toEqual([
      "bun",
      "run",
      "routes:generate",
    ]);
    expect(cmd("npm").scriptRunner(["routes:generate"])).toEqual([
      "npm",
      "run",
      "routes:generate",
    ]);
  });

  it("passes extra args through after the script name", () => {
    expect(cmd("pnpm").scriptRunner(["routes:generate", "--debug"])).toEqual([
      "pnpm",
      "run",
      "routes:generate",
      "--debug",
    ]);
  });
});

describe("PackageManagerCommands.localExec (project-local binary)", () => {
  it("runs pnpm/yarn locals without a registry fetch", () => {
    // pnpm dlx never touches node_modules — exec does.
    expect(cmd("pnpm").localExec(["tsx", "scan.ts"])).toEqual([
      "pnpm",
      "exec",
      "tsx",
      "scan.ts",
    ]);
    // `yarn <bin>` runs the local binary in both v1 and berry.
    expect(cmd("yarn").localExec(["tsx", "scan.ts"])).toEqual([
      "yarn",
      "tsx",
      "scan.ts",
    ]);
  });

  it("keeps bunx/npx, which already prefer a locally installed binary", () => {
    expect(cmd("bun").localExec(["tsx", "scan.ts"])).toEqual([
      "bunx",
      "tsx",
      "scan.ts",
    ]);
    expect(cmd("npm").localExec(["tsx", "scan.ts"])).toEqual([
      "npx",
      "tsx",
      "scan.ts",
    ]);
  });

  it("never emits dlx — the whole point is to skip re-resolution", () => {
    for (const pm of ["pnpm", "yarn", "bun", "npm"] as PackageManager[]) {
      expect(cmd(pm).localExec(["tsx", "scan.ts"])).not.toContain("dlx");
    }
  });
});

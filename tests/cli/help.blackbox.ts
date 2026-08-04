import { describe, expect, it } from "vitest";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";

const execFileAsync = promisify(execFile);

describe("CLI contract", () => {
  it("exposes safe automation flags and the package version", async () => {
    const cli = path.resolve("bin/index.js");
    const env = { ...process.env, FORCE_COLOR: "0" };
    const [{ stdout: help }, { stdout: version }] = await Promise.all([
      execFileAsync(process.execPath, [cli, "--help"], { env }),
      execFileAsync(process.execPath, [cli, "--version"], { env }),
    ]);

    expect(help).toContain("--dry-run");
    expect(help).toContain("--silent");
    expect(help).toContain("--debug");
    expect(help).toContain("--yes");
    expect(help).toContain("--no-interactive");
    expect(help).toContain("--json");
    expect(version.trim()).toBe("0.1.0");
  });
});

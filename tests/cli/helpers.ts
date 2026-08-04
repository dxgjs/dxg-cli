// Shared helpers for CLI black-box tests.
//
// These tests run the *built* binary (bin/index.js) as a child process
// against a throwaway project on disk, asserting only on its stdout/stderr
// and exit code — no internal imports, so they exercise the real CLI
// contract a user would hit.
//
// Every command is combined with --dry-run so the suite stays hermetic:
// the dependency installer and package-manager service short-circuit
// before any network call in dry-run mode (see
// src/installers/dependency-installer.ts and the `mode === "dry-run"`
// guards across the generators). Nothing is installed, nothing is fetched.

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const execFileAsync = promisify(execFile);

export const CLI_PATH = path.resolve("bin/index.js");

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Run the built CLI inside `cwd`. Never throws on a non-zero exit — the
 * exit code is returned so tests can assert on failure paths too.
 */
export async function runCli(
  args: string[],
  cwd: string,
): Promise<RunResult> {
  const env = { ...process.env, FORCE_COLOR: "0" };
  try {
    const { stdout, stderr } = await execFileAsync(
      process.execPath,
      [CLI_PATH, ...args],
      { cwd, env },
    );
    return { stdout, stderr, exitCode: 0 };
  } catch (error) {
    const e = error as {
      stdout?: string;
      stderr?: string;
      code?: number;
    };
    return {
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
      exitCode: typeof e.code === "number" ? e.code : 1,
    };
  }
}

/**
 * Scaffold a minimal Next.js App Router + TypeScript project in a fresh
 * temp directory. Just enough on disk for the detection pipeline to
 * recognize the framework, language, and router. Returns the project
 * root; call `cleanup()` in an afterEach/afterAll to remove it.
 */
export async function scaffoldNextProject(): Promise<{
  dir: string;
  cleanup: () => Promise<void>;
}> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "dxg-cli-"));

  await writeFile(
    path.join(dir, "package.json"),
    JSON.stringify(
      {
        name: "temp-app",
        version: "0.0.0",
        private: true,
        dependencies: { next: "15.0.0", react: "19.0.0" },
      },
      null,
      2,
    ),
    "utf-8",
  );

  await writeFile(
    path.join(dir, "next.config.mjs"),
    "export default {};\n",
    "utf-8",
  );

  await writeFile(
    path.join(dir, "tsconfig.json"),
    JSON.stringify({ compilerOptions: { jsx: "preserve" } }, null, 2),
    "utf-8",
  );

  // app/ marks the App Router; a page anchors it as a real route tree.
  await mkdir(path.join(dir, "app"), { recursive: true });
  await writeFile(
    path.join(dir, "app", "page.tsx"),
    "export default function Page() {\n  return null;\n}\n",
    "utf-8",
  );

  return {
    dir,
    cleanup: () => rm(dir, { recursive: true, force: true }),
  };
}

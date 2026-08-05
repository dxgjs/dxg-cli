import { describe, expect, it } from "vitest";
import { buildJsonEnvelope, toJsonError } from "./json-output";
import { CliError } from "../core/errors";
import type { PipelineOperation } from "../core/context/types";

function ctx(
  operations: PipelineOperation[],
  mode: "live" | "dry-run" = "live",
) {
  return { operations, mode };
}

describe("buildJsonEnvelope", () => {
  it("marks a successful run as ok with its operations", () => {
    const env = buildJsonEnvelope({
      command: "add auth",
      version: "1.2.3",
      context: ctx([
        {
          type: "create",
          description: "wrote auth config",
          filePath: "app/api/auth/route.ts",
          stepName: "install-auth",
        },
        { type: "install", description: "installed better-auth" },
      ]),
    });

    expect(env.dxg).toBe(1);
    expect(env.command).toBe("add auth");
    expect(env.ok).toBe(true);
    expect(env.mode).toBe("live");
    expect(env.version).toBe("1.2.3");
    expect(env.error).toBeNull();
    expect(env.operations).toEqual([
      {
        type: "create",
        description: "wrote auth config",
        path: "app/api/auth/route.ts",
        step: "install-auth",
      },
      { type: "install", description: "installed better-auth" },
    ]);
  });

  it("reports dry-run mode", () => {
    const env = buildJsonEnvelope({
      command: "add tailwind",
      version: "1.0.0",
      context: ctx([], "dry-run"),
    });
    expect(env.mode).toBe("dry-run");
    expect(env.operations).toEqual([]);
  });

  it("marks a failed run as not ok and includes the stable error code", () => {
    const env = buildJsonEnvelope({
      command: "add auth",
      version: "1.0.0",
      context: ctx([{ type: "skip", description: "nothing to do" }]),
      error: new CliError("Better Auth requires a database", {
        code: "DEPENDENCY_REQUIRED",
        fix: "Run `dxg add database` first",
      }),
    });

    expect(env.ok).toBe(false);
    // Operations performed before the failure are preserved.
    expect(env.operations).toHaveLength(1);
    expect(env.error).toEqual({
      code: "DEPENDENCY_REQUIRED",
      kind: "user",
      message: "Better Auth requires a database",
      fix: ["Run `dxg add database` first"],
    });
  });

  it("handles a null context (failure before detection completed)", () => {
    const env = buildJsonEnvelope({
      command: "add auth",
      version: "1.0.0",
      context: null,
      error: new Error("boom"),
    });
    expect(env.ok).toBe(false);
    expect(env.mode).toBe("live");
    expect(env.operations).toEqual([]);
  });

  it("drops out-of-scope skips but keeps verified/declined/absent ones", () => {
    const env = buildJsonEnvelope({
      command: "add database --seed",
      version: "1.0.0",
      context: ctx([
        { type: "create", description: "wrote seed file" },
        {
          type: "skip",
          description: "Prisma client already exists",
          skipReason: "out-of-scope",
        },
        {
          type: "skip",
          description: "Schema verified",
          skipReason: "verified",
        },
        {
          type: "skip",
          description: "Kept existing config",
          skipReason: "declined",
        },
        { type: "skip", description: "legacy skip, no reason" },
      ]),
    });

    // The out-of-scope base skip is gone; everything else survives.
    expect(env.operations).toEqual([
      { type: "create", description: "wrote seed file" },
      { type: "skip", description: "Schema verified" },
      { type: "skip", description: "Kept existing config" },
      { type: "skip", description: "legacy skip, no reason" },
    ]);
  });
});

describe("toJsonError", () => {
  it("classifies an unknown thrown value as an internal bug", () => {
    const err = toJsonError(new Error("kaboom"));
    expect(err).toEqual({
      code: "INTERNAL_ERROR",
      kind: "bug",
      message: "kaboom",
      fix: [],
    });
  });

  it("preserves a CliError's code and kind", () => {
    const err = toJsonError(
      new CliError("bad pm", { code: "PACKAGE_MANAGER_FAILED", kind: "environment" }),
    );
    expect(err.code).toBe("PACKAGE_MANAGER_FAILED");
    expect(err.kind).toBe("environment");
  });
});

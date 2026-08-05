import { describe, expect, it } from "vitest";
import { summarizeOperations } from "./operation-summary";
import type {
  PipelineOperation,
  ProjectContext,
} from "../core/context/types";

function ctx(
  operations: PipelineOperation[],
  opts: { verbose?: boolean; force?: boolean } = {},
): ProjectContext {
  return {
    operations,
    verbose: opts.verbose ?? false,
    force: opts.force ?? false,
  } as ProjectContext;
}

describe("summarizeOperations", () => {
  it("suppresses out-of-scope skips from groups and counts", () => {
    const summary = summarizeOperations(
      ctx([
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
      ]),
    );

    const skipGroup = summary.groups.find((g) => g.type === "skip");
    // The verified skip survives; the out-of-scope one is gone entirely.
    expect(skipGroup?.items).toEqual([
      { description: "Schema verified", stepName: undefined },
    ]);
    const createGroup = summary.groups.find((g) => g.type === "create");
    expect(createGroup?.items).toHaveLength(1);
  });

  it("treats a skip with no reason as visible (legacy behavior)", () => {
    const summary = summarizeOperations(
      ctx([{ type: "skip", description: "legacy skip" }]),
    );
    expect(summary.groups.find((g) => g.type === "skip")?.items).toHaveLength(
      1,
    );
  });

  it("shows detail on verbose or force runs, counts only otherwise", () => {
    const ops: PipelineOperation[] = [
      { type: "create", description: "a" },
    ];
    expect(summarizeOperations(ctx(ops)).showDetail).toBe(false);
    expect(summarizeOperations(ctx(ops, { verbose: true })).showDetail).toBe(
      true,
    );
    expect(summarizeOperations(ctx(ops, { force: true })).showDetail).toBe(
      true,
    );
  });

  it("labels by step only when more than one step contributed", () => {
    const single = summarizeOperations(
      ctx([
        { type: "create", description: "a", stepName: "install-auth" },
        { type: "install", description: "b", stepName: "install-auth" },
      ]),
    );
    expect(single.showStepNames).toBe(false);

    const multi = summarizeOperations(
      ctx([
        { type: "create", description: "a", stepName: "install-auth" },
        { type: "install", description: "b", stepName: "install-database" },
      ]),
    );
    expect(multi.showStepNames).toBe(true);
  });

  it("orders groups create → regenerate → modify → install → skip → error", () => {
    const summary = summarizeOperations(
      ctx([
        { type: "error", description: "e" },
        { type: "skip", description: "s" },
        { type: "install", description: "i" },
        { type: "create", description: "c" },
      ]),
    );
    expect(summary.groups.map((g) => g.type)).toEqual([
      "create",
      "install",
      "skip",
      "error",
    ]);
  });
});

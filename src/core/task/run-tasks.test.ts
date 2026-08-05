import { describe, expect, it, vi } from "vitest";
import { runTasks } from "./run-tasks";
import { recordOperation } from "../context/builder";
import type { ProjectContext } from "../context/types";
import type { StepReporter } from "../pipeline/reporter";
import type { GeneratorTask, TaskContext } from "./types";

function tc(): TaskContext {
  const ctx = { operations: [] } as unknown as ProjectContext;
  const reporter: StepReporter = { note: vi.fn(), warn: vi.fn() };
  return { ctx, reporter };
}

describe("runTasks — role → skipReason matrix", () => {
  it("hides a satisfied precondition as an out-of-scope skip", async () => {
    const t = tc();
    const task: GeneratorTask = {
      name: "base",
      role: "precondition",
      guard: () => ({ satisfied: "already there" }),
      apply: async () => ({ status: "applied", messages: [] }),
    };

    const [result] = await runTasks([task], {}, t);

    expect(result.status).toBe("out-of-scope");
    expect(t.ctx.operations).toEqual([
      { type: "skip", description: "already there", skipReason: "out-of-scope" },
    ]);
  });

  it("shows a satisfied primary task as a verified self-heal skip", async () => {
    const t = tc();
    const task: GeneratorTask = {
      name: "flag",
      role: "primary",
      guard: () => ({ satisfied: "already there" }),
      apply: async () => ({ status: "applied", messages: [] }),
    };

    const [result] = await runTasks([task], {}, t);

    expect(result.status).toBe("verified");
    expect(t.ctx.operations[0].skipReason).toBe("verified");
  });

  it("defaults an unroled task to primary (visible)", async () => {
    const t = tc();
    const task: GeneratorTask = {
      name: "default",
      guard: () => ({ satisfied: "x" }),
      apply: async () => ({ status: "applied", messages: [] }),
    };

    await runTasks([task], {}, t);

    expect(t.ctx.operations[0].skipReason).toBe("verified");
  });

  it("calls apply when the guard says run and returns its result", async () => {
    const t = tc();
    const apply = vi.fn(async () => ({
      status: "applied" as const,
      messages: ["did work"],
    }));
    const task: GeneratorTask = { name: "work", guard: () => "run", apply };

    const [result] = await runTasks([task], {}, t);

    expect(apply).toHaveBeenCalledOnce();
    expect(result).toEqual({ status: "applied", messages: ["did work"] });
  });

  it("classifies a skip the apply itself records by the task's role", async () => {
    const t = tc();
    // A precondition task whose apply discovers there is nothing to do (e.g. a
    // merge that turned out to be a no-op) records its own skip; the ambient
    // scope must still mark it out-of-scope.
    const task: GeneratorTask = {
      name: "merge-noop",
      role: "precondition",
      guard: () => "run",
      apply: async (_d, { ctx }) => {
        recordOperation(ctx, { type: "skip", description: "no changes" });
        return { status: "verified", messages: [] };
      },
    };

    await runTasks([task], {}, t);

    expect(t.ctx.operations[0].skipReason).toBe("out-of-scope");
  });

  it("preserves an explicit skipReason the apply sets (declined wins over scope)", async () => {
    const t = tc();
    const task: GeneratorTask = {
      name: "declined",
      role: "precondition",
      guard: () => "run",
      apply: async (_d, { ctx }) => {
        recordOperation(ctx, {
          type: "skip",
          description: "kept existing",
          skipReason: "declined",
        });
        return { status: "declined", messages: [] };
      },
    };

    await runTasks([task], {}, t);

    expect(t.ctx.operations[0].skipReason).toBe("declined");
  });

  it("lets a guard throw propagate (missing precondition on a sub-flag)", async () => {
    const t = tc();
    const task: GeneratorTask = {
      name: "requires-base",
      guard: () => {
        throw new Error("Run `dxg add database` first");
      },
      apply: async () => ({ status: "applied", messages: [] }),
    };

    await expect(runTasks([task], {}, t)).rejects.toThrow(
      "Run `dxg add database` first",
    );
  });

  it("runs tasks in order and returns one result each", async () => {
    const t = tc();
    const order: string[] = [];
    const make = (name: string): GeneratorTask => ({
      name,
      guard: () => "run",
      apply: async () => {
        order.push(name);
        return { status: "applied", messages: [name] };
      },
    });

    const results = await runTasks([make("a"), make("b"), make("c")], {}, t);

    expect(order).toEqual(["a", "b", "c"]);
    expect(results.map((r) => r.messages[0])).toEqual(["a", "b", "c"]);
  });
});

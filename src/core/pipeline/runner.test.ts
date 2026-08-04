import { describe, expect, it } from "vitest";
import { createBaseContext } from "../context/builder";
import { defaultConfig } from "../../config/defaults";
import { CliError, UserCancelledError } from "../errors";
import { runPipeline } from "./runner";
import type { PipelineStep } from "./types";
import type { ProjectContext } from "../context/types";

function ctx(
  overrides: Partial<Parameters<typeof createBaseContext>[0]> = {},
): ProjectContext {
  // silent by default: keeps the shared terminal from drawing spinners
  // during tests. Callers can still flip mode/force through overrides.
  return createBaseContext({ silent: true, ...overrides, config: defaultConfig });
}

function step(name: string, partial: Partial<PipelineStep> = {}): PipelineStep {
  return {
    name,
    execute: async () => {},
    ...partial,
  };
}

describe("runPipeline", () => {
  it("runs steps in order", async () => {
    const order: string[] = [];
    const pipeline = {
      name: "test",
      steps: [
        step("a", { execute: async () => void order.push("a") }),
        step("b", { execute: async () => void order.push("b") }),
        step("c", { execute: async () => void order.push("c") }),
      ],
    };

    await runPipeline(pipeline, ctx());

    expect(order).toEqual(["a", "b", "c"]);
  });

  it("skips a step whose skipIf returns true and records it", async () => {
    let ran = false;
    const context = ctx();

    await runPipeline(
      {
        name: "test",
        steps: [
          step("skipme", {
            skipIf: async () => true,
            execute: async () => void (ran = true),
          }),
        ],
      },
      context,
    );

    expect(ran).toBe(false);
    expect(context.operations).toHaveLength(1);
    expect(context.operations[0]).toMatchObject({ type: "skip" });
    expect(context.operations[0].description).toMatch(/already configured/i);
  });

  it("skips a step whose required returns false", async () => {
    let ran = false;
    const context = ctx();

    await runPipeline(
      {
        name: "test",
        steps: [
          step("needsforce", {
            required: () => false,
            execute: async () => void (ran = true),
          }),
        ],
      },
      context,
    );

    expect(ran).toBe(false);
    expect(context.operations[0]).toMatchObject({ type: "skip" });
    expect(context.operations[0].description).toMatch(/not passed/i);
  });

  it("skips skipInDryRun steps only in dry-run mode", async () => {
    let ran = false;
    const context = ctx({ mode: "dry-run" });

    await runPipeline(
      {
        name: "test",
        steps: [
          step("writes", {
            skipInDryRun: true,
            execute: async () => void (ran = true),
          }),
        ],
      },
      context,
    );

    expect(ran).toBe(false);
    expect(context.operations[0].description).toMatch(/dry-run/i);
  });

  it("records an error operation and wraps a plain step failure", async () => {
    const context = ctx();
    const pipeline = {
      name: "test",
      steps: [
        step("boom", {
          execute: async () => {
            throw new Error("disk exploded");
          },
        }),
      ],
    };

    await expect(runPipeline(pipeline, context)).rejects.toThrow(
      /Pipeline step "boom" failed/,
    );
    expect(context.operations.some((o) => o.type === "error")).toBe(true);
  });

  it("rethrows a CliError unchanged as control flow", async () => {
    const context = ctx();
    const cliError = new CliError("needs a database");

    await expect(
      runPipeline(
        {
          name: "test",
          steps: [
            step("gate", {
              execute: async () => {
                throw cliError;
              },
            }),
          ],
        },
        context,
      ),
    ).rejects.toBe(cliError);
    // A CliError is a real failure, so it is recorded...
    expect(context.operations.some((o) => o.type === "error")).toBe(true);
  });

  it("does not record an error for a user cancellation", async () => {
    const context = ctx();

    await expect(
      runPipeline(
        {
          name: "test",
          steps: [
            step("cancel", {
              execute: async () => {
                throw new UserCancelledError();
              },
            }),
          ],
        },
        context,
      ),
    ).rejects.toBeInstanceOf(UserCancelledError);
    // Cancellation is not a failure — nothing recorded as an error.
    expect(context.operations.some((o) => o.type === "error")).toBe(false);
  });

  it("stops executing subsequent steps after a failure", async () => {
    let secondRan = false;
    const context = ctx();

    await expect(
      runPipeline(
        {
          name: "test",
          steps: [
            step("first", {
              execute: async () => {
                throw new Error("stop here");
              },
            }),
            step("second", {
              execute: async () => void (secondRan = true),
            }),
          ],
        },
        context,
      ),
    ).rejects.toThrow();

    expect(secondRan).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { recordOperation, withSkipScope } from "./builder";
import type { ProjectContext } from "./types";

function ctx(): ProjectContext {
  return { operations: [] } as unknown as ProjectContext;
}

describe("recordOperation + withSkipScope", () => {
  it("leaves skips unclassified outside any scope", () => {
    const c = ctx();
    recordOperation(c, { type: "skip", description: "x" });
    expect(c.operations[0].skipReason).toBeUndefined();
  });

  it("stamps unclassified skips with the active scope reason", async () => {
    const c = ctx();
    await withSkipScope(c, "out-of-scope", async () => {
      recordOperation(c, { type: "skip", description: "base already there" });
    });
    expect(c.operations[0].skipReason).toBe("out-of-scope");
  });

  it("does not override an explicit skipReason", async () => {
    const c = ctx();
    await withSkipScope(c, "out-of-scope", async () => {
      recordOperation(c, {
        type: "skip",
        description: "kept",
        skipReason: "declined",
      });
    });
    expect(c.operations[0].skipReason).toBe("declined");
  });

  it("only stamps skip operations, not creates/installs", async () => {
    const c = ctx();
    await withSkipScope(c, "out-of-scope", async () => {
      recordOperation(c, { type: "install", description: "installed x" });
    });
    expect(c.operations[0].skipReason).toBeUndefined();
  });

  it("restores the previous scope after the callback, even on throw", async () => {
    const c = ctx();
    await expect(
      withSkipScope(c, "out-of-scope", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    // Scope cleared: a later skip is unclassified again.
    recordOperation(c, { type: "skip", description: "after" });
    expect(c.operations[0].skipReason).toBeUndefined();
  });

  it("supports nesting: inner scope wins, outer restored after", async () => {
    const c = ctx();
    await withSkipScope(c, "out-of-scope", async () => {
      recordOperation(c, { type: "skip", description: "outer" });
      await withSkipScope(c, "verified", async () => {
        recordOperation(c, { type: "skip", description: "inner" });
      });
      recordOperation(c, { type: "skip", description: "outer again" });
    });
    expect(c.operations.map((o) => o.skipReason)).toEqual([
      "out-of-scope",
      "verified",
      "out-of-scope",
    ]);
  });
});

import { describe, it, expect, vi } from "vitest";
import { promptMerge } from "./prompt";
import type { ProjectContext } from "../context/types";
import type { MergeDiff, MergeAction, MergePolicy } from "./types";
import { terminal } from "../terminal";

describe("promptMerge", () => {
  const mockContext: ProjectContext = {
    force: false,
    yes: false,
    noInteractive: false,
    sourceDir: "/tmp/source",
    targetDir: "/tmp/target",
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn()
    }
  };

  const mockDiff: MergeDiff = {
    missing: ["prop1"],
    conflicts: ["prop2"],
    identical: [],
    enriched: []
  };

  it("returns 'replace' when context.force is true", async () => {
    const context = { ...mockContext, force: true };
    const result = await promptMerge("test.ts", mockDiff, context);
    expect(result).toBe("replace");
  });

  it("returns 'merge' when context.yes is true", async () => {
    const context = { ...mockContext, yes: true };
    const result = await promptMerge("test.ts", mockDiff, context);
    expect(result).toBe("merge");
  });

  it("returns 'replace' when existingContent is empty", async () => {
    const result = await promptMerge("test.ts", mockDiff, mockContext, undefined, "");
    expect(result).toBe("replace");
  });

  it("throws CliError when noInteractive is true and file differs", async () => {
    const context = { ...mockContext, noInteractive: true };
    await expect(
      promptMerge("test.ts", mockDiff, context)
    ).rejects.toThrow(/already exists and differs/);
  });

  it("returns 'keep' when there are no differences", async () => {
    const emptyDiff: MergeDiff = {
      missing: [],
      conflicts: [],
      identical: [],
      enriched: []
    };
    const result = await promptMerge("test.ts", emptyDiff, mockContext);
    expect(result).toBe("keep");
  });

  it("shows missing, enriched, and conflicts in terminal output", async () => {
    // For this test, we set enriched to non-empty to cover the info and list calls
    const diffWithEnriched: MergeDiff = {
      missing: ["prop1"],
      conflicts: ["prop2"],
      identical: [],
      enriched: ["prop3"]
    };
    const terminalInfoSpy = vi.spyOn(terminal, "info");
    const terminalWarningSpy = vi.spyOn(terminal, "warning");
    const terminalListSpy = vi.spyOn(terminal, "list");
    const terminalVerboseSpy = vi.spyOn(terminal, "verbose");

    await promptMerge("test.ts", diffWithEnriched, mockContext);

    expect(terminalWarningSpy).toHaveBeenCalledWith(
      expect.stringContaining("differs from the template")
    );
    expect(terminalVerboseSpy).toHaveBeenCalledWith("Missing:");
    expect(terminalListSpy).toHaveBeenCalledWith(["prop1"], 2);
    expect(terminalInfoSpy).toHaveBeenCalledWith(
      "Will be enriched (partial merge):"
    );
    expect(terminalListSpy).toHaveBeenCalledWith(["prop3"], 2);
    expect(terminalWarningSpy).toHaveBeenCalledWith("Only in your file:");
    expect(terminalListSpy).toHaveBeenCalledWith(["prop2"], 2);

    terminalInfoSpy.mockRestore();
    terminalWarningSpy.mockRestore();
    terminalListSpy.mockRestore();
    terminalVerboseSpy.mockRestore();
  });

  it("returns 'merge' when user selects merge option", async () => {
    // Mock the select function from @clack/prompts
    vi.mock("@clack/prompts", () => ({
      select: vi.fn().mockResolvedValue("merge"),
      isCancel: vi.fn().mockReturnValue(false)
    }));

    // Need to reset the module cache to get the mocked version
    vi.resetModules();
    const { promptMerge: localPromptMerge } = await import("./prompt");

    const result = await localPromptMerge("test.ts", mockDiff, mockContext);
    expect(result).toBe("merge");
  });

  it("throws UserCancelledError when user cancels prompt", async () => {
    // Reset module cache first
    vi.resetModules();

    // Mock the select function from @clack/prompts
    vi.mock("@clack/prompts", async () => {
      const actual = await vi.importActual("@clack/prompts");
      return {
        ...actual,
        select: vi.fn().mockResolvedValue(undefined),
        isCancel: vi.fn().mockReturnValue(true)
      };
    });

    const { promptMerge: localPromptMerge } = await import("./prompt");
    const { UserCancelledError } = await import("../errors");

    await expect(
      localPromptMerge("test.ts", mockDiff, mockContext)
    ).rejects.toBeInstanceOf(UserCancelledError);
  });

  it("recursively calls itself when user selects diff option", async () => {
    // Reset module cache first
    vi.resetModules();

    // Mock the select function from @clack/prompts
    vi.mock("@clack/prompts", async () => {
      const actual = await vi.importActual("@clack/prompts");
      return {
        ...actual,
        select: vi.fn()
          .mockResolvedValueOnce("diff") // First call returns "diff"
          .mockResolvedValueOnce("merge"), // Second call returns "merge"
        isCancel: vi.fn().mockReturnValue(false)
      };
    });

    // Import modules AFTER mocking
    const { promptMerge: localPromptMerge } = await import("./prompt");
    const { showDiff } = await import("./diff");
    const showDiffSpy = vi.spyOn(showDiff, "showDiff");

    const result = await localPromptMerge(
      "test.ts",
      mockDiff,
      mockContext,
      "template content",
      "existing content"
    );

    expect(result).toBe("merge");
    expect(showDiffSpy).toHaveBeenCalledWith("existing content", "template content");
    expect(showDiffSpy).toHaveBeenCalledTimes(1);

    showDiffSpy.mockRestore();
  });
});
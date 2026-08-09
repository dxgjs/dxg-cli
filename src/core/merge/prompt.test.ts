import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { ProjectContext } from "../context/types";
import type { MergeDiff } from "./types";
import type { ValidatedDxgConfig } from "../../config/schema";

type MockTerminalInstance = {
  section: ReturnType<typeof vi.fn>;
  info: ReturnType<typeof vi.fn>;
  warning: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
  verbose: ReturnType<typeof vi.fn>;
  list: ReturnType<typeof vi.fn>;
  blank: ReturnType<typeof vi.fn>;
  raw: ReturnType<typeof vi.fn>;
  write: ReturnType<typeof vi.fn>;
  success: ReturnType<typeof vi.fn>;
  task: ReturnType<typeof vi.fn>;
  spinner: ReturnType<typeof vi.fn>;
  isVerbose: ReturnType<typeof vi.fn>;
  isDebug: ReturnType<typeof vi.fn>;
  withConfiguration: ReturnType<typeof vi.fn>;
  configure: ReturnType<typeof vi.fn>;
  reset: ReturnType<typeof vi.fn>;
};

const mockTerminalInstance: MockTerminalInstance = {
  section: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
  verbose: vi.fn(),
  list: vi.fn(),
  blank: vi.fn(),
  raw: vi.fn(),
  write: vi.fn(),
  success: vi.fn(),
  task: vi.fn(),
  spinner: vi.fn().mockReturnValue({
    start: vi.fn(),
    stop: vi.fn()
  }),
  isVerbose: vi.fn().mockReturnValue(false),
  isDebug: vi.fn().mockReturnValue(false),
  withConfiguration: vi.fn().mockImplementation(async (_opts, fn) => {
    return await fn();
  }),
  configure: vi.fn(),
  reset: vi.fn()
};

const mockTerminal = {
  terminal: mockTerminalInstance,
  displayPath: (path: string) => path
};

// Mock @clack/prompts
const mockPrompts = {
  select: vi.fn(),
  isCancel: vi.fn()
};

describe("promptMerge", () => {
  const mockContext: ProjectContext = {
    force: false,
    yes: false,
    noInteractive: false,
    rootPath: "/test",
    config: {} as ValidatedDxgConfig,
    framework: null,
    language: "typescript",
    packageManager: { name: "pnpm" },
    dependencies: {},
    devDependencies: {},
    mode: "live",
    operations: [],
    silent: false,
    verbose: false
  };

  const mockDiff: MergeDiff = {
    missing: ["prop1"],
    conflicts: ["prop2"],
    identical: [],
    enriched: []
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.doMock("../terminal", () => mockTerminal);
    vi.doMock("@clack/prompts", () => mockPrompts);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns 'replace' when context.force is true", async () => {
    const { promptMerge } = await import("./prompt");
    const context = { ...mockContext, force: true };
    const result = await promptMerge("test.ts", mockDiff, context);
    expect(result).toBe("replace");
  });

  it("returns 'merge' when context.yes is true", async () => {
    const { promptMerge } = await import("./prompt");
    const context = { ...mockContext, yes: true };
    const result = await promptMerge("test.ts", mockDiff, context);
    expect(result).toBe("merge");
  });

  it("returns 'replace' when existingContent is empty", async () => {
    const { promptMerge } = await import("./prompt");
    const result = await promptMerge("test.ts", mockDiff, mockContext, undefined, "");
    expect(result).toBe("replace");
  });

  it("throws CliError when noInteractive is true and file differs", async () => {
    const { promptMerge } = await import("./prompt");
    const context = { ...mockContext, noInteractive: true };
    await expect(
      promptMerge("test.ts", mockDiff, context)
    ).rejects.toThrow(/already exists and differs/);
  });

  it("returns 'keep' when there are no differences", async () => {
    const { promptMerge } = await import("./prompt");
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
    const { promptMerge } = await import("./prompt");
    // For this test, we set enriched to non-empty to cover the info and list calls
    const diffWithEnriched: MergeDiff = {
      missing: ["prop1"],
      conflicts: ["prop2"],
      identical: [],
      enriched: ["prop3"]
    };

    await promptMerge("test.ts", diffWithEnriched, mockContext);

    expect(mockTerminal.terminal.warning).toHaveBeenCalledWith(
      expect.stringContaining("differs from the template")
    );
    expect(mockTerminal.terminal.verbose).toHaveBeenCalledWith("Missing:");
    expect(mockTerminal.terminal.list).toHaveBeenCalledWith(["prop1"], 2);
    expect(mockTerminal.terminal.info).toHaveBeenCalledWith(
      "Will be enriched (partial merge):"
    );
    expect(mockTerminal.terminal.list).toHaveBeenCalledWith(["prop3"], 2);
    expect(mockTerminal.terminal.warning).toHaveBeenCalledWith("Only in your file:");
    expect(mockTerminal.terminal.list).toHaveBeenCalledWith(["prop2"], 2);
  });

  it("returns 'merge' when user selects merge option", async () => {
    const { promptMerge: localPromptMerge } = await import("./prompt");

    // Configure the mock for this specific test
    mockPrompts.select.mockResolvedValueOnce("merge");
    mockPrompts.isCancel.mockReturnValue(false);

    const result = await localPromptMerge("test.ts", mockDiff, mockContext);
    expect(result).toBe("merge");
  });

  it("throws UserCancelledError when user cancels prompt", async () => {
    const { promptMerge: localPromptMerge } = await import("./prompt");
    const { UserCancelledError } = await import("../errors");

    // Configure the mock for this specific test
    mockPrompts.select.mockResolvedValueOnce(undefined);
    mockPrompts.isCancel.mockReturnValue(true);

    await expect(
      localPromptMerge("test.ts", mockDiff, mockContext)
    ).rejects.toBeInstanceOf(UserCancelledError);
  });

  it("recursively calls itself when user selects diff option", async () => {
    const { promptMerge: localPromptMerge } = await import("./prompt");
    const diffModule = await import("./diff");
    const showDiffSpy = vi.spyOn(diffModule, "showDiff");

    // Configure the mock for this specific test
    mockPrompts.select
      .mockResolvedValueOnce("diff") // First call returns "diff"
      .mockResolvedValueOnce("merge"); // Second call returns "merge"
    mockPrompts.isCancel.mockReturnValue(false);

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
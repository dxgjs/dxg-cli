// Mock terminal to avoid actual console output
const mockTerminalInstance = {
  section: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

describe("diff", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.doMock("../terminal", () => mockTerminal);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should show added lines in green", async () => {
    // Import the function inside the test to ensure our mock is used
    const { showDiff: localShowDiff } = await import("./diff");
    localShowDiff("", "added line\n");
    expect(mockTerminalInstance.raw).toHaveBeenCalledWith(expect.stringContaining("+ added line"));
  });

  it("should show removed lines in red", async () => {
    // Import the function inside the test to ensure our mock is used
    const { showDiff: localShowDiff } = await import("./diff");
    localShowDiff("removed line\n", "");
    expect(mockTerminalInstance.raw).toHaveBeenCalledWith(expect.stringContaining("- removed line"));
  });

  it("should handle identical strings (no output)", async () => {
    // Import the function inside the test to ensure our mock is used
    const { showDiff: localShowDiff } = await import("./diff");
    localShowDiff("same\n", "same\n");
    // Should not call terminal.raw with any lines
    expect(mockTerminalInstance.raw).not.toHaveBeenCalledWith(expect.stringContaining("+"));
    expect(mockTerminalInstance.raw).not.toHaveBeenCalledWith(expect.stringContaining("-"));
  });

  it("should handle complex diff", async () => {
    // Import the function inside the test to ensure our mock is used
    const { showDiff: localShowDiff } = await import("./diff");
    const existing = "line1\nline2\nline3\n";
    const template = "line1\nLINE2\nline3\nline4\n";
    localShowDiff(existing, template);
    // We expect: -line2, +LINE2, +line4
    expect(mockTerminalInstance.raw).toHaveBeenCalledWith(expect.stringContaining("- line2"));
    expect(mockTerminalInstance.raw).toHaveBeenCalledWith(expect.stringContaining("+ LINE2"));
    expect(mockTerminalInstance.raw).toHaveBeenCalledWith(expect.stringContaining("+ line4"));
  });

  it("should ignore blank lines in diff output (as per filter)", async () => {
    // Import the function inside the test to ensure our mock is used
    const { showDiff: localShowDiff } = await import("./diff");
    localShowDiff("line1\n\nline2\n", "line1\n\n\nline2\n");
    // The function filters out lines with only whitespace, so blank lines are ignored.
    // Therefore, no diff should be reported for blank lines.
    expect(mockTerminalInstance.raw).not.toHaveBeenCalled();
  });
});
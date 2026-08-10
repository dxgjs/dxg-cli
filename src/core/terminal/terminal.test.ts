import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Terminal } from "./logger";
import { displayPath } from "./formatter";
import { isDebugEnabled } from "./config";

describe("Terminal", () => {
  afterEach(() => vi.restoreAllMocks());

  const stripAnsi = (value: string): string =>
    value.replace(
      new RegExp(`${String.fromCharCode(27)}\\[[0-?]*[ -/]*[@-~]`, "g"),
      "",
    );

  it("uses the standardized symbols", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const terminal = new Terminal();

    terminal.success("Done");
    terminal.info("Starting");
    terminal.warning("Skipped");

    expect(
      output.mock.calls.map(([message]) => stripAnsi(String(message))),
    ).toEqual(["✔ Done", "◆ Starting", "⚠ Skipped"]);
  });

  it("hides verbose and debug output by default", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const terminal = new Terminal();

    terminal.verbose("command details");
    terminal.debug("internal details", { secret: true });

    expect(output).not.toHaveBeenCalled();
  });

  it("shows verbose output when verbose flag is set", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const terminal = new Terminal();
    terminal.configure({ verbose: true });

    terminal.verbose("command details");
    terminal.debug("internal details"); // Should not show in verbose-only mode

    expect(output).toHaveBeenCalled();
    const logCalls = output.mock.calls.map(([message]) =>
      stripAnsi(String(message)),
    );
    expect(logCalls).toContain("  command details"); // Indented verbose output
    expect(logCalls).not.toContain("  internal details"); // Debug should not show
  });

  it("shows both verbose and debug output when debug flag is set", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const terminal = new Terminal();
    terminal.configure({ debug: true });

    terminal.verbose("command details");
    terminal.debug("internal details", { secret: true });

    expect(output).toHaveBeenCalled();
    const logCalls = output.mock.calls.map(([message]) =>
      stripAnsi(String(message)),
    );
    expect(logCalls).toContain("  command details"); // Verbose output shown
    expect(logCalls).toContain("  internal details"); // Debug output shown
  });

  it("hides all output in silent mode", () => {
    const output = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const terminal = new Terminal();
    terminal.configure({ silent: true, verbose: true, debug: true });

    terminal.success("Done");
    terminal.info("Info");
    terminal.warning("Warning");
    terminal.verbose("Verbose details");
    terminal.debug("Debug details");
    terminal.section("Section title");
    terminal.list(["Item 1", "Item 2"]);

    expect(output).not.toHaveBeenCalled(); // No stdout output
    // Note: errors still go to stderr, so we don't check error output here for these calls
  });

  it("shows errors in silent mode (to stderr)", () => {
    const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const stderr = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const terminal = new Terminal();
    terminal.configure({ silent: true });

    terminal.error(new Error("Test error"));

    expect(stdout).not.toHaveBeenCalled(); // No stdout
    expect(stderr).toHaveBeenCalled(); // But stderr should have been called
  });

  it("formats errors as title, reason and fix", () => {
    const output = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const terminal = new Terminal();

    terminal.error(new Error("DATABASE_URL is missing"), {
      title: "Failed to connect database",
      fix: "Add DATABASE_URL to your .env file",
    });

    const rendered = output.mock.calls
      .map(([message]) => String(message))
      .join("\n");
    expect(rendered).toContain("✖ Failed to connect database");
    expect(rendered).toContain("Reason:");
    expect(rendered).toContain("DATABASE_URL is missing");
    expect(rendered).toContain("Fix:");
  });

  it("supports isolated writers and resettable configuration", () => {
    const stdout: string[] = [];
    const terminal = new Terminal({
      stdout: (message) => stdout.push(message),
    });

    terminal.configure({ debug: true });
    terminal.debug("internal", { safe: true });
    terminal.reset();
    terminal.debug("hidden");

    expect(stdout.map(stripAnsi)).toEqual(["  internal", "[object Object]"]);
  });

  it("restores the previous configuration after a scoped override", async () => {
    const stdout: string[] = [];
    const terminal = new Terminal({
      stdout: (message) => stdout.push(message),
    });
    terminal.configure({ verbose: true });

    await terminal.withConfiguration({ silent: true }, () => {
      // Suppressed inside the scope.
      terminal.verbose("during");
    });
    // The outer verbose mode is back.
    terminal.verbose("after");

    expect(stdout.map(stripAnsi)).toEqual(["  after"]);
  });

  it("restores the previous configuration even when the scope throws", async () => {
    const stdout: string[] = [];
    const terminal = new Terminal({
      stdout: (message) => stdout.push(message),
    });
    terminal.configure({ verbose: true });

    await expect(
      terminal.withConfiguration({ silent: true }, () => {
        throw new Error("cancelled mid-scope");
      }),
    ).rejects.toThrow("cancelled mid-scope");

    // A thrown scope (declined prompt, cancellation, crashed step) must not
    // leak its silencing into the outer command's output mode.
    terminal.verbose("after throw");

    expect(stdout.map(stripAnsi)).toEqual(["  after throw"]);
  });
});

describe("displayPath", () => {
  it("turns project absolute paths into relative paths", () => {
    const root = path.join(path.parse(process.cwd()).root, "project");
    const expected = path.join("src", "index.ts");
    expect(displayPath(path.join(root, "src", "index.ts"), root)).toBe(
      expected,
    );
  });
});

describe("isDebugEnabled", () => {
  it.each(["1", "true", "YES", "on"])("accepts %s", (value) => {
    expect(isDebugEnabled(value)).toBe(true);
  });

  it.each([undefined, "0", "false", "off", ""])("rejects %s", (value) => {
    expect(isDebugEnabled(value)).toBe(false);
  });
});

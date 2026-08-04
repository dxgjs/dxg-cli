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
});

describe("displayPath", () => {
  it("turns project absolute paths into relative paths", () => {
    expect(displayPath("C:\\project\\src\\index.ts", "C:\\project")).toBe(
      "src\\index.ts",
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

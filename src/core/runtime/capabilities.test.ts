import { describe, expect, it } from "vitest";
import { canAnimate, canPrompt, isCIEnvironment } from "./capabilities";

// A live, interactive terminal that is explicitly not CI. Passing isCI
// keeps these assertions deterministic regardless of where the suite runs
// (a real CI would otherwise flip animation off via env detection).
const LIVE_TTY = { stdoutIsTTY: true, isCI: false } as const;

describe("runtime capabilities", () => {
  it("animates only on a visible TTY", () => {
    expect(canAnimate(false, LIVE_TTY)).toBe(true);
    expect(canAnimate(true, LIVE_TTY)).toBe(false);
    expect(canAnimate(false, { stdoutIsTTY: false, isCI: false })).toBe(false);
  });

  it("never animates when piped (no TTY)", () => {
    // e.g. `dxg add auth | tee log.txt` — stdout is a pipe, not a terminal.
    expect(canAnimate(false, { stdoutIsTTY: false, isCI: false })).toBe(false);
  });

  it("never animates under CI, even if a TTY is reported", () => {
    // Some CI providers hand the process a pseudo-TTY; spinners there
    // render as escape-sequence spam, so animation must stay off.
    expect(canAnimate(false, { stdoutIsTTY: true, isCI: true })).toBe(false);
  });

  it("prompts only for live, visible TTY sessions", () => {
    expect(canPrompt({ mode: "live", silent: false }, LIVE_TTY)).toBe(true);
    expect(canPrompt({ mode: "dry-run", silent: false }, LIVE_TTY)).toBe(false);
    expect(canPrompt({ mode: "live", silent: true }, LIVE_TTY)).toBe(false);
  });

  it("never prompts under CI", () => {
    expect(
      canPrompt(
        { mode: "live", silent: false },
        { stdoutIsTTY: true, isCI: true },
      ),
    ).toBe(false);
  });

  it("never prompts under --no-interactive, even on a live TTY", () => {
    expect(
      canPrompt({ mode: "live", silent: false, noInteractive: true }, LIVE_TTY),
    ).toBe(false);
  });
});

describe("isCIEnvironment", () => {
  it("detects the generic CI marker", () => {
    expect(isCIEnvironment({ CI: "true" })).toBe(true);
    expect(isCIEnvironment({ CI: "1" })).toBe(true);
  });

  it("ignores falsey CI values", () => {
    expect(isCIEnvironment({ CI: "false" })).toBe(false);
    expect(isCIEnvironment({ CI: "0" })).toBe(false);
    expect(isCIEnvironment({ CI: "" })).toBe(false);
    expect(isCIEnvironment({})).toBe(false);
  });

  it("detects provider-specific markers without a generic CI var", () => {
    expect(isCIEnvironment({ GITHUB_ACTIONS: "true" })).toBe(true);
    expect(isCIEnvironment({ GITLAB_CI: "true" })).toBe(true);
  });
});

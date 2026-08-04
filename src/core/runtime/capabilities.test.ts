import { describe, expect, it } from "vitest";
import { canAnimate, canPrompt } from "./capabilities";

describe("runtime capabilities", () => {
  it("animates only on a visible TTY", () => {
    expect(canAnimate(false, { stdoutIsTTY: true })).toBe(true);
    expect(canAnimate(true, { stdoutIsTTY: true })).toBe(false);
    expect(canAnimate(false, { stdoutIsTTY: false })).toBe(false);
  });

  it("prompts only for live, visible TTY sessions", () => {
    expect(
      canPrompt({ mode: "live", silent: false }, { stdoutIsTTY: true }),
    ).toBe(true);
    expect(
      canPrompt({ mode: "dry-run", silent: false }, { stdoutIsTTY: true }),
    ).toBe(false);
    expect(
      canPrompt({ mode: "live", silent: true }, { stdoutIsTTY: true }),
    ).toBe(false);
  });
});

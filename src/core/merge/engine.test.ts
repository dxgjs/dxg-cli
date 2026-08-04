import { describe, it, expect } from "vitest";
import { mergeTS, applyPatches } from "./engine";

describe("mergeTS", () => {
  it("merges simple variable blocks", () => {
    const template = `import { a } from "a";
const config = { a: 1, b: 2 };
export default config;`;
    const existing = `import { a } from "a";
const config = { a: 1, c: 3 };
export default config;`;

    const result = mergeTS(template, existing, "existing");
    expect(result.output).toContain("a: 1");
  });

  it("injects missing imports", () => {
    const template = `import { a } from "a";
import { b } from "b";
export const x = 1;`;
    const existing = `import { a } from "a";
export const x = 1;`;

    const result = mergeTS(template, existing, "existing");
    expect(result.output).toContain('import { b } from "b"');
  });
});

describe("extractBlock (via applyPatches)", () => {
  it("does not crash on regex metacharacters in Prisma block names", () => {
    const content = `model User* {
  id Int @id
}`;
    // The "*" in the block name would previously crash the regex
    const result = applyPatches(content, [], "prisma");
    expect(result).toBe(content);
  });

  it("handles special regex characters safely", () => {
    const content = `generator client$ {
  provider = "prisma-client-js"
}`;
    const result = applyPatches(content, [], "prisma");
    expect(result).toBe(content);
  });
});

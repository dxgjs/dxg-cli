import { describe, it, expect } from "vitest";
import { extractBlocks } from "./extractor";

describe("extractBlocks", () => {
  it("preserves exact text for empty input", () => {
    const input = "";
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for whitespace-only input", () => {
    const input = "   \n\t\n  ";
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for single import", () => {
    const input = `import { a } from "a";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for multiple imports", () => {
    const input = `import { a } from "a";
import { b } from "b";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text with whitespace between statements", () => {
    const input = `import { a } from "a";

import { b } from "b";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text with line comments", () => {
    const input = `// comment
import { a } from "a";
// another comment
import { b } from "b";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text with block comments", () => {
    const input = `/*
 * multi-line
 * comment
 */
import { a } from "a";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for variable declarations", () => {
    const input = `const config = { a: 1 };
let count = 0;
var name = "test";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for function declarations", () => {
    const input = `function handler() {
  return true;
}

const arrow = () => {
  return false;
};`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for class declarations", () => {
    const input = `class User {
  constructor(public id: number) {}
}

interface Props {
  name: string;
}`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for export statements", { timeout: 15000 }, () => {
    const input = `export const value = 42;
export function helper() {}
export * from "./utils";
export { Type } from "./types";`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for trailing content", () => {
    const input = `import { a } from "a";
// trailing comment
`;
    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("preserves exact text for complex real-world example", () => {
    const input = `'use client';

import { useState } from "react";
import type { User } from "@/types";

// Component props interface
interface Props {
  initialCount?: number;
}

export default function Counter({ initialCount = 0 }: Props) {
  const [count, setCount] = useState(initialCount);

  return (
    <div>
      <p>Count: {count}</p>
      <button onClick={() => setCount(count + 1)}>
        Increment
      </button>
    </div>
  );
}`;

    const blocks = extractBlocks(input);
    const output = blocks.map(b => b.raw).join("");
    expect(output).toBe(input);
  });

  it("correctly classifies block kinds", () => {
    const input = `import { a } from "a";
const b = 1;
function test() {}
class MyClass {}
interface IProps {}
type T = string;
enum Status { Active, Inactive }
export default function helper() {}
export * from "./utils";`;

    const blocks = extractBlocks(input);

    // Check we have the right number of blocks
    expect(blocks.length).toBe(9);

    // Check kinds are correctly identified
    const kinds = blocks.map(b => b.kind);
    expect(kinds).toContain("import");
    expect(kinds).toContain("variable");
    expect(kinds).toContain("function");
    expect(kinds).toContain("class");
    expect(kinds).toContain("interface");
    expect(kinds).toContain("type");
    expect(kinds).toContain("enum");
    expect(kinds).toContain("export-default");
    expect(kinds).toContain("export");
  });
});
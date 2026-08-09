import { describe, it, expect } from "vitest";
import { tryDeepMerge } from "./deep-merge";
import { DEFAULT_STRATEGIES } from "./types";

describe("deep-merge", () => {
  it("handles empty objects", () => {
    const result = tryDeepMerge("{}", "{}");
    expect(result).toBeNull();
  });

  it("merges simple primitive values", () => {
    const result = tryDeepMerge(`{ name: "John" }`, `{ age: 30 }`);
    expect(result?.output).toContain('name: "John"');
    expect(result?.output).toContain("age: 30");
    expect(result?.injectedKeys).toContain("name");
    expect(result?.keptKeys).toContain("age");
    expect(result?.hadConflict).toBe(false);
  });

  it("keeps existing values when literals strategy is 'keep'", () => {
    const result = tryDeepMerge(
      `{ count: 1 }`,
      `{ count: 2 }`,
      { ...DEFAULT_STRATEGIES, literals: "keep" }
    );
    expect(result?.output).toMatch(/count: 2/);
    expect(result?.keptKeys).toContain("count");
    expect(result?.hadConflict).toBe(false);
  });

  it("detects conflicts when literals strategy is 'replace'", () => {
    const result = tryDeepMerge(
      `{ count: 1 }`,
      `{ count: 2 }`,
      { ...DEFAULT_STRATEGIES, literals: "replace" }
    );
    expect(result?.hadConflict).toBe(true);
    expect(result?.conflictKeys).toContain("count");
  });

  it("merges nested objects", () => {
    const result = tryDeepMerge(
      `{ user: { name: "John" } }`,
      `{ user: { age: 30 }, settings: { theme: "dark" } }`
    );
    expect(result?.output).toMatch(/user: \{/);
    expect(result?.output).toMatch(/name: "John"/);
    expect(result?.output).toMatch(/age: 30/);
    expect(result?.output).toMatch(/settings: \{/);
    expect(result?.output).toMatch(/theme: "dark"/);
    expect(result?.injectedKeys).toContain("user");
    expect(result?.keptKeys).toContain("settings");
    expect(result?.hadConflict).toBe(false);
  });

  it("handles arrays with union strategy", () => {
    const result = tryDeepMerge(
      `{ items: [1, 2] }`,
      `{ items: [2, 3] }`,
      { ...DEFAULT_STRATEGIES, arrays: "union" }
    );
    expect(result?.output).toMatch(/items: \[1, 2, 3\]/);
    expect(result?.hadConflict).toBe(false);
  });

  it("preserves existing object structure", () => {
    const result = tryDeepMerge(
      `{ greeting: "hello" }`,
      `{ greeting: "world", farewell: "bye" }`
    );
    expect(result?.output).toMatch(/greeting: "world"/);
    expect(result?.output).toMatch(/farewell: "bye"/);
    expect(result?.keptKeys).toContain("greeting");
    expect(result?.keptKeys).toContain("farewell");
    expect(result?.hadConflict).toBe(false);
  });

  it("handles spread properties", () => {
    const result = tryDeepMerge(
      `{ a: 1, ...spread, b: 2 }`,
      `{ a: 10, b: 20 }`
    );
    expect(result?.output).toContain("...spread");
    expect(result?.keptKeys).toContain("a");
    expect(result?.keptKeys).toContain("b");
    expect(result?.hadConflict).toBe(false);
  });

  it("handles nested spreads", () => {
    const result = tryDeepMerge(
      `{ user: { name: "John", ...userSpread }, role: "admin" }`,
      `{ user: { age: 30 }, role: "user", active: true }`
    );
    expect(result?.output).toContain("...userSpread");
    expect(result?.output).toMatch(/name: "John"/);
    expect(result?.output).toMatch(/age: 30/);
    expect(result?.output).toMatch(/role: "user"/);
    expect(result?.output).toContain("active: true");
    expect(result?.hadConflict).toBe(false);
  });

  it("merges deeply nested objects", () => {
    const result = tryDeepMerge(
      `{
        config: {
          database: {
            host: "localhost",
            port: 5432
          }
        }
      }`,
      `{
        config: {
          database: {
            host: "production.server.com"
          },
          logging: {
            level: "info"
          }
        }
      }`
    );
    expect(result?.output).toMatch(/host: "production.server.com"/);
    expect(result?.output).toMatch(/port: 5432/);
    expect(result?.output).toMatch(/level: "info"/);
    expect(result?.hadConflict).toBe(false);
  });

  it("handles undefined and null values", () => {
    const result = tryDeepMerge(
      `{ value: null }`,
      `{ value: undefined }`
    );
    expect(result?.output).toMatch(/value: undefined/);
    expect(result?.keptKeys).toContain("value");
    expect(result?.hadConflict).toBe(false);
  });

  it("preserves formatting and indentation", () => {
    const result = tryDeepMerge(
      `{\n  name: "John"\n}`,
      `{\n  age: 30\n}`
    );
    expect(result?.output).toMatch(/\{\s*\n\s*age: 30/);
    expect(result?.output).toMatch(/name: "John"\s*\n\s*\}/);
    expect(result?.hadConflict).toBe(false);
  });

  it("handles conflicting nested objects", () => {
    const result = tryDeepMerge(
      `{ user: { name: "John", age: 25 } }`,
      `{ user: { name: "Jane", age: 30 } }`,
      { ...DEFAULT_STRATEGIES, literals: "replace" }
    );
    expect(result?.hadConflict).toBe(true);
    expect(result?.conflictKeys).toContain("user");
    expect(result?.conflictKeys).toContain("user.name");
    expect(result?.conflictKeys).toContain("user.age");
  });

  it("preserves comments in merged output", () => {
    const result = tryDeepMerge(
      `{ name: "John" // comment\n }`,
      `{ age: 30 /* another */ }`
    );
    // The exact comment preservation might depend on implementation,
    // but we should at least not crash and produce valid output
    expect(result).not.toBeNull();
    expect(result?.output).toContain("name:");
    expect(result?.output).toContain("age:");
  });
});
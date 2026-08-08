import { describe, it, expect } from "vitest";
import { parseObjectEntries, reconstructObject } from "./object-parser";

describe("object-parser", () => {
  it("parses empty object", () => {
    const entries = parseObjectEntries("{}");
    expect(entries).toHaveLength(0);

    const reconstructed = reconstructObject(entries, "", "  ");
    expect(reconstructed).toBe("{}");
  });

  it("parses simple object with string values", () => {
    const input = `{ name: "John", age: "30" }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("name");
    expect(entries[0].value.kind).toBe("string");
    expect(entries[0].value.raw).toBe('"John"');
    expect(entries[1].key).toBe("age");
    expect(entries[1].value.kind).toBe("string");
    expect(entries[1].value.raw).toBe('"30"');

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("parses object with number values", () => {
    const input = `{ count: 42, price: 19.99 }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("count");
    expect(entries[0].value.kind).toBe("number");
    expect(entries[0].value.raw).toBe("42");
    expect(entries[1].key).toBe("price");
    expect(entries[1].value.kind).toBe("number");
    expect(entries[1].value.raw).toBe("19.99");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("parses object with boolean values", () => {
    const input = `{ isActive: true, isEnabled: false }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("isActive");
    expect(entries[0].value.kind).toBe("boolean");
    expect(entries[0].value.raw).toBe("true");
    expect(entries[1].key).toBe("isEnabled");
    expect(entries[1].value.kind).toBe("boolean");
    expect(entries[1].value.raw).toBe("false");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("parses object with null and undefined values", () => {
    const input = `{ value1: null, value2: undefined }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("value1");
    expect(entries[0].value.kind).toBe("null");
    expect(entries[0].value.raw).toBe("null");
    expect(entries[1].key).toBe("value2");
    expect(entries[1].value.kind).toBe("undefined");
    expect(entries[1].value.raw).toBe("undefined");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("parses object with array values", () => {
    const input = `{ items: [1, 2, 3], tags: ["a", "b"] }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("items");
    expect(entries[0].value.kind).toBe("array");
    expect(entries[0].value.raw).toBe("[1, 2, 3]");
    expect(entries[1].key).toBe("tags");
    expect(entries[1].value.kind).toBe("array");
    expect(entries[1].value.raw).toBe('["a", "b"]');

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("parses object with nested object values", () => {
    const input = `{ user: { name: "John", age: 30 }, settings: { theme: "dark" } }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("user");
    expect(entries[0].value.kind).toBe("object");
    expect(entries[0].value.entries).toHaveLength(2);
    expect(entries[1].key).toBe("settings");
    expect(entries[1].value.kind).toBe("object");
    expect(entries[1].value.entries).toHaveLength(1);

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      // For object values, we need to check the nested entries
      if (entries[i].value.kind === "object" && entries[i].value.entries) {
        expect(reconstructedEntries[i].value.entries).toHaveLength(entries[i].value.entries!.length);
        for (let j = 0; j < entries[i].value.entries!.length; j++) {
          expect(reconstructedEntries[i].value.entries![j].key).toBe(entries[i].value.entries![j].key);
          expect(reconstructedEntries[i].value.entries![j].value.kind).toBe(entries[i].value.entries![j].value.kind);
          expect(reconstructedEntries[i].value.entries![j].value.raw).toBe(entries[i].value.entries![j].value.raw);
        }
      }
    }
  });

  it("handles trailing commas", () => {
    const input = `{ name: "John", age: 30, }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("name");
    expect(entries[1].key).toBe("age");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Trailing comma should be removed in reconstruction
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      // Note: trailing comma is removed, so we don't expect it in the raw value
      // But we do expect the same semantic meaning
    }
    // The key test: the object should parse to the same entries (without the trailing comma)
    expect(reconstructedEntries[0].key).toBe("name");
    expect(reconstructedEntries[1].key).toBe("age");
  });

  it("handles whitespace and newlines", () => {
    const input = `{\n  name: "John",\n  age: 30\n}`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);

    const reconstructed = reconstructObject(entries, "", "  ");
    // Should preserve semantic meaning
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("preserves trailing comments on values", () => {
    const input = `{ name: "John" // comment\n, age: 30 /* another */ }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].trailingComment).toBe("// comment");
    expect(entries[1].trailingComment).toBe("/* another */");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Comments should be preserved
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].trailingComment).toBe(entries[i].trailingComment);
    }
  });

  it("handles quoted keys", () => {
    const input = `{ "first name": "John", 'last-name': "Doe" }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(2);
    expect(entries[0].key).toBe("first name");
    expect(entries[0].keyRaw).toBe('"first name"');
    expect(entries[1].key).toBe("last-name");
    expect(entries[1].keyRaw).toBe("'last-name'");

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].keyRaw).toBe(entries[i].keyRaw);
    }
  });

  it("handles string values with different quote types", () => {
    const input = `{ double: "hello", single: 'world', backtick: \`template\` }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(3);
    expect(entries[0].value.kind).toBe("string");
    expect(entries[0].value.raw).toBe('"hello"');
    expect(entries[1].value.kind).toBe("string");
    expect(entries[1].value.raw).toBe("'world'");
    expect(entries[2].value.kind).toBe("string");
    expect(entries[2].value.raw).toBe('`template`');

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("handles single-line objects with multiple properties", () => {
    const input = `{ a: 1, b: 2, c: "three" }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(3);
    expect(entries[0].key).toBe("a");
    expect(entries[0].value.kind).toBe("number");
    expect(entries[0].value.raw).toBe("1");
    expect(entries[1].key).toBe("b");
    expect(entries[1].value.kind).toBe("number");
    expect(entries[1].value.raw).toBe("2");
    expect(entries[2].key).toBe("c");
    expect(entries[2].value.kind).toBe("string");
    expect(entries[2].value.raw).toBe('"three"');

    const reconstructed = reconstructObject(entries, "", "  ");
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      expect(reconstructedEntries[i].key).toBe(entries[i].key);
      expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
      expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
    }
  });

  it("handles spread properties", () => {
    const input = `{ a: 1, ...spread, b: 2 }`;
    const entries = parseObjectEntries(input);
    expect(entries).toHaveLength(3);
    expect(entries[0].key).toBe("a");
    expect(entries[1].isSpread).toBe(true);
    expect(entries[2].key).toBe("b");

    const reconstructed = reconstructObject(entries, "", "  ");
    // The spread should be preserved as-is
    // Check that parsing the reconstructed object gives the same entries
    const reconstructedEntries = parseObjectEntries(reconstructed);
    expect(reconstructedEntries).toHaveLength(entries.length);
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].isSpread) {
        expect(reconstructedEntries[i].isSpread).toBe(true);
        expect(reconstructedEntries[i].key).toBe(entries[i].key);
      } else {
        expect(reconstructedEntries[i].key).toBe(entries[i].key);
        expect(reconstructedEntries[i].value.kind).toBe(entries[i].value.kind);
        expect(reconstructedEntries[i].value.raw).toBe(entries[i].value.raw);
      }
    }
  });
});
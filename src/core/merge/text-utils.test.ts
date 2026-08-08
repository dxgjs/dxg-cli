import { describe, it, expect } from "vitest";
import {
  trimQuotes,
  trimTrailingComma,
  getLeadingWhitespace,
  isIdentifier,
  readIdentifierToken,
  findLineCommentIndex,
  findBlockCommentIndex,
  findFirstCommentIndex,
  normalizeWhitespace,
  squashBlankLines,
  shortHash,
} from "./text-utils";

describe("text-utils", () => {
  describe("trimQuotes", () => {
    it("should remove matching quotes", () => {
      expect(trimQuotes('"hello"')).toBe("hello");
      expect(trimQuotes("'world'")).toBe("world");
      expect(trimQuotes("`template`")).toBe("template");
    });

    it("should not remove non-matching quotes", () => {
      expect(trimQuotes('"hello\'')).toBe('"hello\'');
      expect(trimQuotes("'hello\"")).toBe("'hello\"");
    });

    it("should return unchanged for too short strings", () => {
      expect(trimQuotes("")).toBe("");
      expect(trimQuotes("a")).toBe("a");
      expect(trimQuotes('"')).toBe('"');
    });
  });

  describe("trimTrailingComma", () => {
    it("should remove trailing comma and whitespace", () => {
      expect(trimTrailingComma("hello, ")).toBe("hello");
      expect(trimTrailingComma("world,\t")).toBe("world");
      expect(trimTrailingComma("test,\n")).toBe("test");
    });

    it("should not remove if no trailing comma", () => {
      expect(trimTrailingComma("hello")).toBe("hello");
      expect(trimTrailingComma("hello ")).toBe("hello");
    });

    it("should handle multiple whitespace", () => {
      expect(trimTrailingComma("a,   \t\n")).toBe("a");
    });
  });

  describe("getLeadingWhitespace", () => {
    it("should return leading spaces", () => {
      expect(getLeadingWhitespace("  hello")).toBe("  ");
      expect(getLeadingWhitespace("\tworld")).toBe("\t");
      expect(getLeadingWhitespace(" \t test")).toBe(" \t ");
    });

    it("should return empty string for no leading whitespace", () => {
      expect(getLeadingWhitespace("hello")).toBe("");
      expect(getLeadingWhitespace("")).toBe("");
    });
  });

  describe("isIdentifier", () => {
    it("should return true for valid identifiers", () => {
      expect(isIdentifier("foo")).toBe(true);
      expect(isIdentifier("_foo")).toBe(true);
      expect(isIdentifier("$foo")).toBe(true);
      expect(isIdentifier("foo123")).toBe(true);
      expect(isIdentifier("Foo")).toBe(true);
    });

    it("should return false for invalid identifiers", () => {
      expect(isIdentifier("")).toBe(false);
      expect(isIdentifier("123foo")).toBe(false);
      expect(isIdentifier("foo-bar")).toBe(false);
      expect(isIdentifier("foo.bar")).toBe(false);
    });
  });

  describe("readIdentifierToken", () => {
    it("should read identifier token", () => {
      expect(readIdentifierToken("foo bar")).toEqual({ value: "foo", endIndex: 3 });
      expect(readIdentifierToken("_foo123", 0)).toEqual({ value: "_foo123", endIndex: 7 });
      expect(readIdentifierToken("foo", 0)).toEqual({ value: "foo", endIndex: 3 });
    });

    it("should return null for invalid start", () => {
      expect(readIdentifierToken("123foo", 0)).toBeNull();
      expect(readIdentifierToken("", 0)).toBeNull();
      expect(readIdentifierToken("-foo", 0)).toBeNull();
    });

    it("should work with start index", () => {
      expect(readIdentifierToken("  foo", 2)).toEqual({ value: "foo", endIndex: 5 });
    });
  });

  describe("findLineCommentIndex", () => {
    it("should find line comment", () => {
      expect(findLineCommentIndex("hello // comment")).toBe(6);
      expect(findLineCommentIndex("// comment")).toBe(0);
      expect(findLineCommentIndex("  // indent")).toBe(2);
    });

    it("should ignore comments in strings", () => {
      expect(findLineCommentIndex('"http://example.com" // real')).toBe(21);
      expect(findLineCommentIndex(`'not a comment // in string' // real`)).toBe(29);
      expect(findLineCommentIndex("`template ${1+1}` // real")).toBe(18);
    });

    it("should return -1 if not found", () => {
      expect(findLineCommentIndex("hello world")).toBe(-1);
      expect(findLineCommentIndex("")).toBe(-1);
    });
  });

  describe("findBlockCommentIndex", () => {
    it("should find block comment", () => {
      expect(findBlockCommentIndex("hello /* comment */")).toBe(6);
      expect(findBlockCommentIndex("/* comment */")).toBe(0);
      expect(findBlockCommentIndex("  /* indent */")).toBe(2);
    });

    it("should ignore block comments in strings", () => {
      expect(findBlockCommentIndex('"http://example.com" /* not */')).toBe(21);
      expect(findBlockCommentIndex(`'not a comment /* in string */' /* real */`)).toBe(32);
    });

    it("should return -1 if not found", () => {
      expect(findBlockCommentIndex("hello world")).toBe(-1);
      expect(findBlockCommentIndex("")).toBe(-1);
    });
  });

  describe("findFirstCommentIndex", () => {
    it("should return the earliest comment", () => {
      expect(findFirstCommentIndex("/* block */ // line")).toBe(0);
      expect(findFirstCommentIndex("// line /* block */")).toBe(0);
      expect(findFirstCommentIndex("code /* block */ more // line")).toBe(5);
      expect(findFirstCommentIndex("code // line /* block */")).toBe(5);
    });

    it("should return -1 if no comments", () => {
      expect(findFirstCommentIndex("hello world")).toBe(-1);
    });
  });

  describe("normalizeWhitespace", () => {
    it("should normalize whitespace", () => {
      expect(normalizeWhitespace("hello   world")).toBe("hello world");
      expect(normalizeWhitespace("hello\t\tworld")).toBe("hello world");
      expect(normalizeWhitespace("hello\n\nworld")).toBe("hello world");
      expect(normalizeWhitespace("  hello   world  ")).toBe("hello world");
    });

    it("should handle empty string", () => {
      expect(normalizeWhitespace("")).toBe("");
    });
  });

  describe("squashBlankLines", () => {
    it("should squash multiple blank lines", () => {
      expect(squashBlankLines("a\n\n\nb")).toBe("a\n\nb");
      expect(squashBlankLines("\n\n\na\n\n\nb\n\n\n")).toBe("\na\n\nb\n");
    });

    it("should handle no blank lines", () => {
      expect(squashBlankLines("a\nb\nc")).toBe("a\nb\nc");
    });

    it("should handle only blank lines", () => {
      expect(squashBlankLines("\n\n\n")).toBe("");
    });
  });

  describe("shortHash", () => {
    it("should return a hash", () => {
      expect(shortHash("")).toMatch(/^[0-9a-f]{8}$/);
      expect(shortHash("hello")).toMatch(/^[0-9a-f]{8}$/);
      expect(shortHash("hello")).toBe(shortHash("hello")); // deterministic
      expect(shortHash("hello")).not.toBe(shortHash("world"));
    });
  });
});
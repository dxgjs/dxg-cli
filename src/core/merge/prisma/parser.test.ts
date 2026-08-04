import { describe, expect, it } from "vitest";
import { parsePrismaBlocks } from "./parser";

describe("parsePrismaBlocks", () => {
  it("returns no blocks for empty or whitespace-only input", () => {
    expect(parsePrismaBlocks("")).toEqual([]);
    expect(parsePrismaBlocks("\n  \n\t\n")).toEqual([]);
  });

  it("parses a datasource block with its kind, name, key, and fields", () => {
    const blocks = parsePrismaBlocks(
      [
        "datasource db {",
        '  provider = "postgresql"',
        '  url      = env("DATABASE_URL")',
        "}",
      ].join("\n"),
    );

    expect(blocks).toHaveLength(1);
    const [block] = blocks;
    expect(block.kind).toBe("datasource");
    expect(block.name).toBe("db");
    expect(block.key).toBe("datasource::db");
    expect(block.fields?.map((f) => f.name)).toEqual(["provider", "url"]);
  });

  it("reconstructs the block body verbatim in raw, closing with a brace", () => {
    const blocks = parsePrismaBlocks(
      ["model User {", "  id Int @id", "}"].join("\n"),
    );

    expect(blocks[0].raw).toBe(["model User {", "  id Int @id", "}"].join("\n"));
  });

  it("distinguishes each block kind", () => {
    const blocks = parsePrismaBlocks(
      [
        "generator client {",
        '  provider = "prisma-client-js"',
        "}",
        "",
        "enum Role {",
        "  USER",
        "  ADMIN",
        "}",
      ].join("\n"),
    );

    expect(blocks.map((b) => b.kind)).toEqual(["generator", "enum"]);
    expect(blocks.map((b) => b.name)).toEqual(["client", "Role"]);
  });

  it("flags block-level directives (@@) as directive fields", () => {
    const blocks = parsePrismaBlocks(
      [
        "model Post {",
        "  id     Int    @id @default(autoincrement())",
        "  slug   String",
        "  @@unique([slug])",
        "}",
      ].join("\n"),
    );

    const fields = blocks[0].fields ?? [];
    const directive = fields.find((f) => f.name === "unique");
    expect(directive?.isDirective).toBe(true);
    // A regular column is not a directive.
    expect(fields.find((f) => f.name === "id")?.isDirective).toBe(false);
  });

  it("groups consecutive leading comments into a single comment block", () => {
    const blocks = parsePrismaBlocks(
      [
        "// first line",
        "// second line",
        "model User {",
        "  id Int @id",
        "}",
      ].join("\n"),
    );

    expect(blocks[0].kind).toBe("comment");
    expect(blocks[0].raw).toBe("// first line\n// second line");
    expect(blocks[1].kind).toBe("model");
  });

  it("does not treat comment lines inside a block as fields", () => {
    const blocks = parsePrismaBlocks(
      [
        "model User {",
        "  // a note",
        "  id Int @id",
        "}",
      ].join("\n"),
    );

    expect(blocks[0].fields?.map((f) => f.name)).toEqual(["id"]);
  });

  it("keeps consecutive top-level blocks separate", () => {
    const blocks = parsePrismaBlocks(
      [
        "model User {",
        "  id     Int    @id",
        "  posts  Post[] @relation(fields: [id], references: [authorId])",
        "}",
        "",
        "model Post {",
        "  authorId Int",
        "}",
      ].join("\n"),
    );

    // Both top-level models must be recognized as separate blocks.
    expect(blocks.map((b) => b.name)).toEqual(["User", "Post"]);
  });

  it("captures free-standing lines outside any block as raw blocks", () => {
    const blocks = parsePrismaBlocks("generator");

    expect(blocks).toHaveLength(1);
    expect(blocks[0].kind).toBe("raw");
  });

  it("does not read a header without an opening brace as a block", () => {
    // `model User` with no `{` on the line is not a valid block header.
    const blocks = parsePrismaBlocks("model User");

    expect(blocks[0].kind).toBe("raw");
  });
});

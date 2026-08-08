import { describe, expect, it } from "vitest";
import { mergePrisma } from "./merger";

describe("mergePrisma", () => {
  it("merges empty schemas", () => {
    const result = mergePrisma("", "");
    expect(result.output).toBe("");
    expect(result.items).toEqual([]);
  });

  it("injects template blocks when existing is empty", () => {
    const template = "model User { id Int }";
    const existing = "";
    const result = mergePrisma(template, existing);
    expect(result.output).toBe("model User {\n id Int \n}\n");
    expect(result.items).toEqual([
      { action: "inject", key: "User" },
    ]);
  });

  it("keeps existing blocks when template is empty", () => {
    const template = "";
    const existing = "model User { id Int }";
    const result = mergePrisma(template, existing);
    expect(result.output).toBe("model User {\n id Int \n}\n");
    expect(result.items).toEqual([
      { action: "keep", key: "model User" },
    ]);
  });

  it("skips identical blocks", () => {
    const template = "model User { id Int }";
    const existing = "model User { id Int }";
    const result = mergePrisma(template, existing);
    expect(result.output).toBe("model User {\n id Int \n}\n");
    expect(result.items).toEqual([
      { action: "skip", key: "model User" },
    ]);
  });

  it("handles conflict strategy 'existing'", () => {
    const template = 'model User { id Int @default(0) }';
    const existing = 'model User { id Int @default(1) }';
    const result = mergePrisma(template, existing, "existing");
    expect(result.output).toBe('model User {\n id Int @default(1) \n}\n');
    expect(result.items).toEqual([
      { action: "conflict", key: "model User", fields: [{ action: "conflict", name: "id" }] },
    ]);
  });

  it("handles conflict strategy 'template'", () => {
    const template = 'model User { id Int @default(0) }';
    const existing = 'model User { id Int @default(1) }';
    const result = mergePrisma(template, existing, "template");
    expect(result.output).toBe('model User {\n id Int @default(0) \n}\n');
    expect(result.items).toEqual([
      { action: "conflict", key: "model User", fields: [{ action: "conflict", name: "id" }] },
    ]);
  });

  it("merges multiple blocks", () => {
    const template = `
      model User {
        id   Int    @id
        name String
      }

      model Post {
        title String
      }
    `;
    const existing = `
      model User {
        id   Int    @id
        email String
      }

      model Profile {
        bio String
      }
    `;
    const result = mergePrisma(template, existing);
    expect(result.output).toContain("model User {");
    expect(result.output).toContain("id   Int    @id");
    expect(result.output).toContain("name String");
    expect(result.output).toContain("email String");
    expect(result.output).toContain("model Post {");
    expect(result.output).toContain("title String");
    expect(result.output).toContain("model Profile {");
    expect(result.output).toContain("bio String");
    // Check that we have the right actions at the block level
    const blockActions = result.items.map((item) => item.action);
    expect(blockActions).toContain("inject"); // for Post and Profile blocks
    expect(blockActions).toContain("keep");   // for Profile block
    expect(blockActions).toContain("merged"); // for User block (has both inject and keep fields)
    // Check that we have the right field actions within the User block
    const userBlock = result.items.find(item => item.key === "model User");
    expect(userBlock).toBeDefined();
    if (userBlock && userBlock.fields) {
      const fieldActions = userBlock.fields.map((field) => field.action);
      expect(fieldActions).toContain("skip");   // for id field (identical in both)
      expect(fieldActions).toContain("inject"); // for name field (only in template)
      expect(fieldActions).toContain("keep");   // for email field (only in existing)
    }
  });

  it("handles comment blocks", () => {
    const template = "// This is a comment\nmodel User { id Int }";
    const existing = "// Another comment\nmodel User { id Int }";
    const result = mergePrisma(template, existing);
    expect(result.output).toContain("// Another comment");
    expect(result.output).toContain("model User {");
    expect(result.items).toEqual([
      { action: "skip", key: "comment::// Another comment" }, // comment block (uses existing comment)
      { action: "skip", key: "model User" },
    ]);
  });

  it("handles raw blocks (free-standing lines)", () => {
    const template = "generator client {\n  provider = \"prisma-client-js\"\n}\nmodel User { id Int }";
    const existing = "datasource db {\n  provider = \"postgresql\"\n}\nmodel User { id Int }";
    const result = mergePrisma(template, existing);
    expect(result.output).toContain("generator client {");
    expect(result.output).toContain("provider = \"prisma-client-js\"");
    expect(result.output).toContain("datasource db {");
    expect(result.output).toContain("provider = \"postgresql\"");
    expect(result.output).toContain("model User {");
  });
});
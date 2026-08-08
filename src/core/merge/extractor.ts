// AST extractor using ts-morph
//
// Walks the file's top-level statements ONCE, in source order, and slices
// `raw` for each block with a cursor over the full source text — from the
// end of the previous statement (or file start) through the end of this
// one. That's what makes extraction lossless: every byte of the file
// belongs to exactly one block's `raw` (blank lines, orphaned comments,
// directive prologues like "use client", anything), so concatenating all
// blocks in order reproduces the original file exactly.
//
// The previous version only recognized a closed list of constructs
// (import/variable/function/class/interface/type/export-default) via
// separate per-kind loops; anything else — enums, `export * from`,
// `declare global {}`, bare top-level statements, a comment not
// immediately attached to a recognized node — was invisible to it and
// silently dropped from the merged output. This version still special-
// cases the constructs that benefit from name-based matching (so e.g. a
// template's `export const auth = ...` still matches an existing one by
// name), but anything unrecognized falls through to a generic "statement"
// block instead of vanishing.
//
// One tradeoff: because a block's `raw` absorbs the gap before it (which
// may include a comment that was, syntactically, trailing on the
// *previous* statement rather than leading on this one), a comment can end
// up attributed to the following block instead of the one a human would
// consider it to belong to. That only affects which block a comment
// travels with if that block is dropped/reordered — it never causes the
// comment's text to be lost.

import { Node, Project, type Statement } from "ts-morph";
import type { MergeBlock } from "./types";
import { shortHash, normalizeWhitespace } from "./text-utils";

export function extractBlocks(src: string): MergeBlock[] {
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile("__temp__.ts", src, {
    overwrite: true,
  });

  const fullText = sourceFile.getFullText();
  const blocks: MergeBlock[] = [];
  let cursor = 0;

  for (const stmt of sourceFile.getStatements()) {
    const info = classifyStatement(stmt);
    const raw = fullText.slice(cursor, stmt.getEnd());
    cursor = stmt.getEnd();

    blocks.push({
      kind: info.kind,
      name: info.name,
      key: info.key,
      raw,
      matchText: info.matchText,
      node: stmt,
    });
  }

  // Anything after the last statement — trailing comments, a dangling
  // blank line, or (for a comment-only/empty file) everything — has no
  // statement to attach to. Keep it as its own block rather than drop it.
  const leftover = fullText.slice(cursor);
  if (leftover.length > 0) {
    const normalized = normalizeWhitespace(leftover);
    blocks.push({
      kind: "trailing",
      name: "trailing content",
      key: `trailing::${shortHash(normalized)}`,
      raw: leftover,
      matchText: normalized,
    });
  }

  sourceFile.delete();

  return blocks;
}

interface StatementInfo {
  kind: string;
  name: string;
  key: string;
  matchText: string;
}

function classifyStatement(stmt: Statement): StatementInfo {
  if (Node.isImportDeclaration(stmt)) {
    const name = stmt.getModuleSpecifierValue();
    return {
      kind: "import",
      name,
      key: `import::${name}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isVariableStatement(stmt)) {
    // One block per statement (not per declarator) — `const a = 1, b = 2;`
    // is a single unit of text; splitting it into two blocks that both
    // claim the whole statement's raw text used to duplicate it whenever
    // only one of the two ended up kept.
    const names = stmt.getDeclarations().map((d) => d.getName());
    const name = names.join(", ");
    return {
      kind: "variable",
      name,
      key: `var::${names.join(",")}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isFunctionDeclaration(stmt)) {
    // Check if this is a default export function
    if (stmt.hasExportKeyword() && stmt.isDefaultExport()) {
      const name = stmt.getName();
      return {
        kind: "export-default",
        name: name ?? "default",
        key: "export-default",
        matchText: stmt.getText(),
      };
    }

    const name = stmt.getName();
    if (name) {
      return {
        kind: "function",
        name,
        key: `fn::${name}`,
        matchText: stmt.getText(),
      };
    }
  }

  if (Node.isClassDeclaration(stmt)) {
    // Check if this is a default export class
    if (stmt.hasExportKeyword() && stmt.isDefaultExport()) {
      return {
        kind: "export-default",
        name: "default",
        key: "export-default",
        matchText: stmt.getText(),
      };
    }

    const name = stmt.getName();
    if (name) {
      return {
        kind: "class",
        name,
        key: `class::${name}`,
        matchText: stmt.getText(),
      };
    }
  }

  if (Node.isInterfaceDeclaration(stmt)) {
    // Check if this is a default export interface
    if (stmt.hasExportKeyword() && stmt.isDefaultExport()) {
      return {
        kind: "export-default",
        name: "default",
        key: "export-default",
        matchText: stmt.getText(),
      };
    }

    const name = stmt.getName();
    return {
      kind: "interface",
      name,
      key: `interface::${name}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isTypeAliasDeclaration(stmt)) {
    // Check if this is a default export type alias
    if (stmt.hasExportKeyword() && stmt.isDefaultExport()) {
      return {
        kind: "export-default",
        name: "default",
        key: "export-default",
        matchText: stmt.getText(),
      };
    }

    const name = stmt.getName();
    return {
      kind: "type",
      name,
      key: `type::${name}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isEnumDeclaration(stmt)) {
    const name = stmt.getName();
    return {
      kind: "enum",
      name,
      key: `enum::${name}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isExportAssignment(stmt)) {
    return {
      kind: "export-default",
      name: "default",
      key: "export-default",
      matchText: stmt.getText(),
    };
  }

  if (Node.isExportDeclaration(stmt)) {
    // `export * from "x"` / `export { a, b } from "x"` / `export { a }`
    const moduleSpecifier = stmt.getModuleSpecifierValue();
    const named = stmt
      .getNamedExports()
      .map((e) => e.getName())
      .sort();
    const label =
      named.length > 0
        ? `export { ${named.join(", ")} }${moduleSpecifier ? ` from "${moduleSpecifier}"` : ""}`
        : `export * from "${moduleSpecifier ?? ""}"`;
    return {
      kind: "export",
      name: label,
      key: `export::${moduleSpecifier ?? ""}::${named.join(",")}`,
      matchText: stmt.getText(),
    };
  }

  if (Node.isModuleDeclaration(stmt)) {
    const name = stmt.getName();
    return {
      kind: "module",
      name,
      key: `module::${name}`,
      matchText: stmt.getText(),
    };
  }

  // Anything else: directive prologues ("use client"), bare expression
  // statements, ambient declarations we didn't special-case above, etc.
  // Keyed by a hash of its own (normalized) text so an identical statement
  // present in both template and existing still matches and dedupes,
  // while the label stays short enough to show in a CLI list.
  const text = stmt.getText();
  const label = text.split("\n")[0].trim().slice(0, 40);
  return {
    kind: "statement",
    name: label,
    key: `stmt::${shortHash(normalizeWhitespace(text))}`,
    matchText: text,
  };
}

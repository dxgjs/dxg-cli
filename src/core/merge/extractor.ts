// AST extractor using ts-morph
// Extracts typed nodes from TypeScript/JavaScript source files
// Preserves leading and trailing comments

import { Project, type Node } from "ts-morph";
import type { MergeBlock } from "./types";

export function extractBlocks(src: string): MergeBlock[] {
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile("__temp__.ts", src, {
    overwrite: true,
  });

  const blocks: MergeBlock[] = [];
  const fullText = sourceFile.getFullText();

  // Helper to get node text with leading comments
  function getTextWithComments(node: Node): string {
    const leadingComments = node.getLeadingCommentRanges();
    if (leadingComments.length === 0) return node.getText();

    const start = leadingComments[0].getPos();
    const end = leadingComments[leadingComments.length - 1].getEnd();
    const comments = fullText.slice(start, end);
    return comments + "\n" + node.getText();
  }

  // Imports
  for (const imp of sourceFile.getImportDeclarations()) {
    const moduleSpecifier = imp.getModuleSpecifierValue();
    blocks.push({
      kind: "import",
      name: moduleSpecifier,
      key: `import::${moduleSpecifier}`,
      raw: getTextWithComments(imp),
      node: imp,
    });
  }

  // Variable declarations
  for (const varDecl of sourceFile.getVariableStatements()) {
    const declarations = varDecl.getDeclarations();
    for (const decl of declarations) {
      const name = decl.getName();
      blocks.push({
        kind: "variable",
        name,
        key: `var::${name}`,
        raw: getTextWithComments(varDecl),
        node: varDecl,
      });
    }
  }

  // Functions
  for (const fn of sourceFile.getFunctions()) {
    const name = fn.getName();
    if (name) {
      blocks.push({
        kind: "function",
        name,
        key: `fn::${name}`,
        raw: getTextWithComments(fn),
        node: fn,
      });
    }
  }

  // Classes
  for (const cls of sourceFile.getClasses()) {
    const name = cls.getName();
    if (name) {
      blocks.push({
        kind: "class",
        name,
        key: `class::${name}`,
        raw: getTextWithComments(cls),
        node: cls,
      });
    }
  }

  // Interfaces
  for (const iface of sourceFile.getInterfaces()) {
    blocks.push({
      kind: "interface",
      name: iface.getName(),
      key: `interface::${iface.getName()}`,
      raw: getTextWithComments(iface),
      node: iface,
    });
  }

  // Type aliases
  for (const typeAlias of sourceFile.getTypeAliases()) {
    blocks.push({
      kind: "type",
      name: typeAlias.getName(),
      key: `type::${typeAlias.getName()}`,
      raw: getTextWithComments(typeAlias),
      node: typeAlias,
    });
  }

  // Export assignments (export default ...)
  for (const exp of sourceFile.getExportAssignments()) {
    blocks.push({
      kind: "export-default",
      name: "default",
      key: "export-default",
      raw: getTextWithComments(exp),
      node: exp,
    });
  }

  // After extracting all blocks, check for trailing content
  const lastBlock = blocks[blocks.length - 1];
  if (lastBlock && lastBlock.node) {
    const trailingComments = lastBlock.node.getTrailingCommentRanges();
    if (trailingComments.length > 0) {
      const start = trailingComments[0].getPos();
      const end = trailingComments[trailingComments.length - 1].getEnd();
      const trailing = fullText.slice(start, end);
      // Append trailing content to the last block
      lastBlock.raw = lastBlock.raw + trailing;
    }
  }

  // Clean up
  sourceFile.delete();

  return blocks;
}

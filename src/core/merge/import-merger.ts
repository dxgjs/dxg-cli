// Import merger
// Merges import declarations from two source strings

import { Project } from "ts-morph";

/**
 * Merge two import declarations.
 * Combines named imports, preserves default import, keeps the module specifier.
 *
 * @param templateImport - The import from the template (e.g., "import { A } from 'x'")
 * @param existingImport - The import from the existing file (e.g., "import { B } from 'x'")
 * @returns The merged import string
 */
export function mergeImports(
  templateImport: string,
  existingImport: string,
): string {
  const template = parseImport(templateImport);
  const existing = parseImport(existingImport);

  if (!template || !existing) {
    return existingImport;
  }

  if (template.namespaceImport || existing.namespaceImport) {
    return existingImport;
  }

  // Keyed by the LOCAL (possibly aliased) name so `Foo` and `Foo as Bar`
  // are never collapsed into one another — losing an alias here would
  // leave any code in the file that references `Bar` pointing at nothing.
  const namedByLocalName = new Map<string, NamedImport>();
  for (const named of [...existing.namedImports, ...template.namedImports]) {
    // existing wins on an exact local-name collision (same rule as the
    // rest of mergeTS: the user's file wins over the template).
    if (!namedByLocalName.has(named.localName)) {
      namedByLocalName.set(named.localName, named);
    }
  }
  const allNamed = [...namedByLocalName.values()].sort((a, b) =>
    a.localName.localeCompare(b.localName),
  );
  const moduleSpecifier = existing.moduleSpecifier || template.moduleSpecifier;
  const defaultImport = existing.defaultImport || template.defaultImport;
  const isTypeOnly = existing.isTypeOnly && template.isTypeOnly;

  const parts: string[] = ["import"];

  if (isTypeOnly) {
    parts.push("type");
  }

  if (defaultImport) {
    // Attach the comma to the default token so the space-joined parts
    // render as `React, { ... }` and not `React , { ... }`.
    parts.push(allNamed.length > 0 ? `${defaultImport},` : defaultImport);
  }

  if (allNamed.length > 0) {
    parts.push(
      `{ ${allNamed.map((n) => (n.aliasName ? `${n.importedName} as ${n.aliasName}` : n.localName)).join(", ")} }`,
    );
  }

  parts.push("from");
  parts.push(`'${moduleSpecifier}'`);

  return parts.join(" ") + ";";
}

interface NamedImport {
  /** The exported name on the other side, e.g. `Foo` in `Foo as Bar`. */
  importedName: string;
  /** The alias, if any — `Bar` in `Foo as Bar`. */
  aliasName: string | null;
  /** What code in this file actually refers to it: aliasName ?? importedName. */
  localName: string;
}

function parseImport(raw: string): {
  moduleSpecifier: string;
  defaultImport: string | null;
  namespaceImport: string | null;
  namedImports: NamedImport[];
  isTypeOnly: boolean;
} | null {
  try {
    const project = new Project({ useInMemoryFileSystem: true });
    const sourceFile = project.createSourceFile("__temp__.ts", raw, {
      overwrite: true,
    });
    const declaration = sourceFile.getImportDeclarations()[0];

    if (!declaration) {
      sourceFile.delete();
      return null;
    }

    const result = {
      moduleSpecifier: declaration.getModuleSpecifierValue(),
      defaultImport: declaration.getDefaultImport()?.getText() ?? null,
      namespaceImport: declaration.getNamespaceImport()?.getText() ?? null,
      namedImports: declaration.getNamedImports().map((imp) => {
        const aliasNode = imp.getAliasNode();
        const importedName = imp.getNameNode().getText();
        const aliasName = aliasNode ? aliasNode.getText() : null;
        return {
          importedName,
          aliasName,
          localName: aliasName ?? importedName,
        };
      }),
      isTypeOnly: declaration.isTypeOnly(),
    };

    sourceFile.delete();
    return result;
  } catch {
    return null;
  }
}

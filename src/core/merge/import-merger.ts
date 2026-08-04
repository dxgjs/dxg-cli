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

  const allNamed = [
    ...new Set([...existing.namedImports, ...template.namedImports]),
  ].sort();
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
    parts.push(`{ ${allNamed.join(", ")} }`);
  }

  parts.push("from");
  parts.push(`'${moduleSpecifier}'`);

  return parts.join(" ") + ";";
}

function parseImport(raw: string): {
  moduleSpecifier: string;
  defaultImport: string | null;
  namespaceImport: string | null;
  namedImports: string[];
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
      namedImports: declaration.getNamedImports().map((imp) => imp.getName()),
      isTypeOnly: declaration.isTypeOnly(),
    };

    sourceFile.delete();
    return result;
  } catch {
    return null;
  }
}

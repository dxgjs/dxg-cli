// TypeScript AST transformer using ts-morph
// Provides safe, idempotent modifications to TypeScript source files

import {
  Project,
  SyntaxKind,
  StructureKind,
  type SourceFile,
  type ImportDeclarationStructure,
  type ObjectLiteralExpression,
} from "ts-morph";
import type { ProjectContext } from "../../core/context/types";
import type {
  Transformer,
  TransformResult,
  ImportToAdd,
  ConfigPropertyUpdate,
} from "../types";

export interface TypeScriptTransformOptions {
  /** Imports to add to the file */
  imports?: ImportToAdd[];
  /** Configuration properties to update */
  configUpdates?: ConfigPropertyUpdate[];
}

export class TypeScriptTransformer implements Transformer {
  readonly name = "typescript-transformer";

  private project: Project;

  constructor() {
    this.project = new Project({
      useInMemoryFileSystem: true,
      skipAddingFilesFromTsConfig: true,
    });
  }

  canHandle(filePath: string): boolean {
    return /\.(ts|tsx|mts|cts)$/.test(filePath);
  }

  async transform(
    sourceCode: string,
    _context: ProjectContext,
    options?: Record<string, unknown>,
  ): Promise<TransformResult> {
    const opts = options as TypeScriptTransformOptions | undefined;
    const changes: string[] = [];

    // Create a virtual file in the in-memory project
    const virtualFile = this.project.createSourceFile(
      "__virtual__.ts",
      sourceCode,
      {
        overwrite: true,
      },
    );

    try {
      // Apply import additions
      if (opts?.imports && opts.imports.length > 0) {
        for (const imp of opts.imports) {
          const added = this.addImportIfMissing(virtualFile, imp);
          if (added) {
            changes.push(`Added import: ${this.describeImport(imp)}`);
          }
        }
      }

      // Apply configuration updates
      if (opts?.configUpdates && opts.configUpdates.length > 0) {
        for (const update of opts.configUpdates) {
          const updated = this.updateConfigProperty(virtualFile, update);
          if (updated) {
            changes.push(
              `Updated config: ${update.path.join(".")} = ${JSON.stringify(update.value)}`,
            );
          }
        }
      }

      const resultCode = virtualFile.getFullText();

      return {
        changed: changes.length > 0,
        code: resultCode,
        changes,
      };
    } finally {
      // Clean up virtual file to prevent memory leaks
      virtualFile.delete();
    }
  }

  /**
   * Add an import declaration if it doesn't already exist.
   * Handles merging with existing imports from the same module.
   */
  private addImportIfMissing(
    sourceFile: SourceFile,
    importToAdd: ImportToAdd,
  ): boolean {
    const existingImports = sourceFile.getImportDeclarations();
    const matchingImport = existingImports.find(
      (imp) => imp.getModuleSpecifierValue() === importToAdd.moduleSpecifier,
    );

    if (matchingImport) {
      // Module is already imported - check if we need to add named imports
      return this.mergeNamedImports(matchingImport, importToAdd);
    }

    // Add a brand new import declaration
    this.addNewImport(sourceFile, importToAdd);
    return true;
  }

  /**
   * Merge new named imports into an existing import declaration.
   * Handles deduplication and proper formatting.
   */
  private mergeNamedImports(
    importDeclaration: ReturnType<SourceFile["getImportDeclarations"]>[number],
    importToAdd: ImportToAdd,
  ): boolean {
    if (!importToAdd.namedImports || importToAdd.namedImports.length === 0) {
      return false;
    }

    const existingNamedImports = importDeclaration.getNamedImports();
    const existingNames = new Set(
      existingNamedImports.map((ni) => ni.getName()),
    );

    let addedAny = false;

    for (const name of importToAdd.namedImports) {
      if (!existingNames.has(name)) {
        importDeclaration.addNamedImport(name);
        existingNames.add(name);
        addedAny = true;
      }
    }

    return addedAny;
  }

  /**
   * Add a completely new import declaration to the file.
   * Inserts after the last existing import to preserve ordering.
   */
  private addNewImport(sourceFile: SourceFile, importToAdd: ImportToAdd): void {
    const structure: ImportDeclarationStructure = {
      kind: StructureKind.ImportDeclaration,
      moduleSpecifier: importToAdd.moduleSpecifier,
      isTypeOnly: importToAdd.isTypeOnly ?? false,
    };

    if (importToAdd.defaultImport) {
      structure.defaultImport = importToAdd.defaultImport;
    }

    if (importToAdd.namedImports && importToAdd.namedImports.length > 0) {
      structure.namedImports = importToAdd.namedImports.map((name) => ({
        name,
      }));
    }

    if (importToAdd.namespaceImport) {
      structure.namespaceImport = importToAdd.namespaceImport;
    }

    const lastImport = sourceFile.getLastChildByKind(
      SyntaxKind.ImportDeclaration,
    );
    if (lastImport) {
      sourceFile.insertImportDeclaration(
        lastImport.getChildIndex() + 1,
        structure,
      );
    } else {
      sourceFile.addImportDeclaration(structure);
    }
  }

  /**
   * Update a property in a configuration object.
   * Traverses nested object literals to find the target property.
   */
  private updateConfigProperty(
    sourceFile: SourceFile,
    update: ConfigPropertyUpdate,
  ): boolean {
    // Find all object literals in the file
    const objectLiterals = sourceFile.getDescendantsOfKind(
      SyntaxKind.ObjectLiteralExpression,
    );

    for (const obj of objectLiterals) {
      const result = this.traverseAndUpdate(
        obj,
        update.path,
        update.value,
        update.ifNotExists,
      );
      if (result) {
        return true;
      }
    }

    return false;
  }

  /**
   * Recursively traverse object literals to find and update the target property.
   */
  private traverseAndUpdate(
    objectLiteral: ObjectLiteralExpression,
    path: string[],
    value: unknown,
    ifNotExists?: boolean,
  ): boolean {
    if (path.length === 0) {
      return false;
    }

    const [currentKey, ...restPath] = path;
    const property = objectLiteral.getProperty(currentKey);

    if (!property) {
      return false;
    }

    if (restPath.length === 0) {
      // We've reached the target property
      if (ifNotExists) {
        // Don't modify existing values when ifNotExists is true
        return false;
      }

      // Update the property value
      if (property.getKind() === SyntaxKind.PropertyAssignment) {
        const assignment = property.asKindOrThrow(
          SyntaxKind.PropertyAssignment,
        );
        assignment.setInitializer(JSON.stringify(value));
        return true;
      }

      return false;
    }

    // Traverse deeper into nested objects
    if (
      property.getKind() === SyntaxKind.PropertyAssignment ||
      property.getKind() === SyntaxKind.ShorthandPropertyAssignment
    ) {
      const childValue = property
        .getChildren()
        .find(
          (child) => child.getKind() === SyntaxKind.ObjectLiteralExpression,
        );

      if (childValue?.getKind() === SyntaxKind.ObjectLiteralExpression) {
        return this.traverseAndUpdate(
          childValue.asKindOrThrow(SyntaxKind.ObjectLiteralExpression),
          restPath,
          value,
          ifNotExists,
        );
      }
    }

    return false;
  }

  /**
   * Generate a human-readable description of an import for logging
   */
  private describeImport(imp: ImportToAdd): string {
    const parts: string[] = [];

    if (imp.defaultImport) {
      parts.push(imp.defaultImport);
    }
    if (imp.namedImports && imp.namedImports.length > 0) {
      parts.push(`{ ${imp.namedImports.join(", ")} }`);
    }
    if (imp.namespaceImport) {
      parts.push(`* as ${imp.namespaceImport}`);
    }

    return `${parts.join(", ")} from '${imp.moduleSpecifier}'`;
  }
}

// Transformation engine type definitions
// AST-based code transformations for safe project modifications

import type { ProjectContext } from "../core/context/types";

/**
 * Supported transformation target types
 */
export type TransformTarget = "typescript" | "javascript" | "tsx" | "jsx";

/**
 * Result of a transformation operation
 */
export interface TransformResult {
  /** Whether the transformation modified anything */
  changed: boolean;

  /** The resulting source code */
  code: string;

  /** Description of what was changed */
  changes: string[];
}

/**
 * Base interface for all code transformers.
 * Transformers modify source code using AST manipulation,
 * never string replacement.
 */
export interface Transformer {
  /** Unique transformer name */
  readonly name: string;

  /** Check if this transformer is applicable to the given file */
  canHandle(filePath: string, content: string): boolean;

  /**
   * Apply the transformation to the source code.
   * Returns the modified code and a list of applied changes.
   * Must be idempotent: applying twice produces the same result.
   */
  transform(
    sourceCode: string,
    context: ProjectContext,
    options?: Record<string, unknown>,
  ): Promise<TransformResult>;
}

/**
 * An import declaration to add to a file
 */
export interface ImportToAdd {
  /** Module specifier (e.g., 'next/server', './auth') */
  moduleSpecifier: string;
  /** Named imports (e.g., ['NextRequest', 'NextResponse']) */
  namedImports?: string[];
  /** Default import name */
  defaultImport?: string;
  /** Namespace import alias */
  namespaceImport?: string;
  /** Whether this is a type-only import */
  isTypeOnly?: boolean;
}

/**
 * A configuration object property to add or update
 */
export interface ConfigPropertyUpdate {
  /** Object path (e.g., ['experimental', 'serverActions']) */
  path: string[];
  /** New value to set */
  value: unknown;
  /** Only add if not already present */
  ifNotExists?: boolean;
}

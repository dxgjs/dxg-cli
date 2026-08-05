// Component scaffolding types for Better Auth generator.
//
// Generalizes the form-component pattern to support arbitrary component
// templates (single files or directory trees) with their shadcn/ui dependencies
// and npm dependencies. Adding a new scaffold is now a data entry in the
// registry, not a new handler AND not new detection fields.

import type { Dependency } from "../../../installers/types";
import type { ProjectContext } from "../../../core/context/types";
import type { ResolvedPaths } from "../../../core/path-resolver";

/**
 * A single-file component scaffold: one template → one destination file.
 * Example: sign-in-form.tsx.tpl → components/auth/sign-in-form.tsx
 */
export interface SingleFileScaffold {
  type: "single-file";
  /** Scaffold identifier (used for task name, detection flags, registry key). */
  name: string;
  /** Template path relative to templates/ root (e.g. "auth/sign-in-form.tsx.tpl"). */
  templatePath: string;
  /**
   * Destination path resolver. Receives resolved paths and context to compute
   * the destination. Example: `(paths, ctx) => path.join(paths.components, "auth", "sign-in-form.tsx")`
   */
  destinationPath: (paths: ResolvedPaths, ctx: ProjectContext) => string;
  /** Optional shadcn/ui components this scaffold requires. */
  shadcnRequirements?: string[];
  /** Optional npm dependencies this scaffold requires. */
  dependencies?: Dependency[];
}

/**
 * A directory-based scaffold: multiple templates → multiple destination files.
 * Example: a "dashboard" scaffold rendering several components into components/dashboard/.
 */
export interface DirectoryScaffold {
  type: "directory";
  name: string;
  /**
   * List of templates and their destinations. Each template is rendered
   * independently; all must succeed for the scaffold to be marked applied.
   */
  templates: Array<{
    templatePath: string;
    destinationPath: (paths: ResolvedPaths, ctx: ProjectContext) => string;
  }>;
  shadcnRequirements?: string[];
  dependencies?: Dependency[];
}

export type ComponentScaffold = SingleFileScaffold | DirectoryScaffold;

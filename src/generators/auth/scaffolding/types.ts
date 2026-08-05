// Component scaffolding types for Better Auth generator.
//
// Generalizes the form-component pattern to support arbitrary component
// templates (single files or directory trees) with their shadcn/ui dependencies
// and npm dependencies. Adding a new scaffold is now a data entry in the
// registry, not a new handler.

import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import type { Dependency } from "../../../installers/types";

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
   * Destination path resolver. Receives detection to access computed paths.
   * Example: `(d) => d.signInFormPath`
   */
  destinationPath: (detection: BetterAuthDetectionResult) => string;
  /**
   * Existence check. Returns true when the scaffold is already present.
   * Example: `(d) => d.hasSignInForm`
   */
  existsCheck: (detection: BetterAuthDetectionResult) => boolean;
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
    destinationPath: (detection: BetterAuthDetectionResult) => string;
  }>;
  /**
   * Existence check for the whole scaffold. When true, all templates are
   * assumed present and the scaffold task skips.
   */
  existsCheck: (detection: BetterAuthDetectionResult) => boolean;
  shadcnRequirements?: string[];
  dependencies?: Dependency[];
}

export type ComponentScaffold = SingleFileScaffold | DirectoryScaffold;

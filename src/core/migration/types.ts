// Migration system types

import type { ProjectContext } from "../context/types";
import type { FilePatch, MergeAction } from "../merge";

export interface MigrationFile {
  /** Path relative to project root */
  path: string;
  /** Template content after migration */
  template?: string;
  /** Merge strategy for this file */
  strategy: MergeAction;
  /** Targeted patches to apply */
  patches?: FilePatch[];
}

export interface Migration {
  /** Unique migration identifier (e.g., "2026-07-prisma-v7") */
  id: string;
  /** Human-readable description */
  description: string;
  /** Framework this migration applies to (null = all) */
  framework?: string | null;
  /** Files to migrate */
  files: MigrationFile[];
  /** Check if this migration is needed */
  isNeeded(context: ProjectContext): Promise<boolean>;
}

export interface MigrationRecord {
  id: string;
  appliedAt: string;
  status: "applied" | "skipped" | "failed";
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
  failed: { id: string; error: string }[];
}

// Transformation pipeline
// Orchestrates multiple transformers over a set of files

import path from "node:path";
import fg from "fast-glob";
import type { ProjectContext } from "../core/context/types";
import { recordOperation } from "../core/context/builder";
import { type FsExtraModule, getFs } from "../utils/fs";
import { TypeScriptTransformer } from "./typescript/typescript-transformer";
import { SwcTransformer } from "./javascript/swc-transformer";
import type { Transformer } from "./types";
import { terminal } from "../core/terminal";

export interface TransformationJob {
  /** File pattern to match (glob) */
  pattern: string;
  /** Transformer to use */
  transformer: Transformer;
  /** Transformer-specific options */
  options?: Record<string, unknown>;
}

export interface TransformationReport {
  /** Files that were modified */
  modified: string[];
  /** Files that were skipped (no changes needed) */
  skipped: string[];
  /** Files that failed transformation */
  failed: { file: string; error: string }[];
}

/**
 * Run a batch of transformations across files matching patterns.
 * Supports dry-run mode and full rollback on failure.
 */
export async function runTransformations(
  jobs: TransformationJob[],
  context: ProjectContext,
): Promise<TransformationReport> {
  const report: TransformationReport = {
    modified: [],
    skipped: [],
    failed: [],
  };

  // Track original file contents for rollback
  const backups = new Map<string, string>();
  const fs = await getFs();

  for (const job of jobs) {
    const files = await fg(job.pattern, {
      cwd: context.rootPath,
      ignore: ["node_modules/**", ".next/**", "dist/**", "build/**"],
      absolute: true,
    });

    for (const filePath of files) {
      const relativePath = path.relative(context.rootPath, filePath);

      try {
        // Read the original file content
        const originalContent = await fs.readFile(filePath, "utf-8");

        // Check if the transformer can handle this file
        if (!job.transformer.canHandle(filePath, originalContent)) {
          report.skipped.push(relativePath);
          continue;
        }

        // Apply the transformation
        const result = await job.transformer.transform(
          originalContent,
          context,
          job.options,
        );

        if (!result.changed) {
          report.skipped.push(relativePath);
          continue;
        }

        // In dry-run mode, don't write to disk
        if (context.mode === "dry-run") {
          recordOperation(context, {
            type: "modify",
            description: `Would modify: ${relativePath}`,
            filePath: relativePath,
          });
          report.modified.push(relativePath);
          continue;
        }

        // Backup original content before writing
        if (!backups.has(filePath)) {
          backups.set(filePath, originalContent);
        }

        // Write the transformed code atomically (temp file then rename) to
        // avoid partial writes if the process crashes mid-transformation.
        const tempPath = `${filePath}.dxg-tmp-${process.pid}`;
        try {
          await fs.writeFile(tempPath, result.code, "utf-8");
          await fs.move(tempPath, filePath, { overwrite: true });
        } catch (writeError) {
          if (await fs.pathExists(tempPath)) await fs.remove(tempPath);
          throw writeError;
        }

        recordOperation(context, {
          type: "modify",
          description: `Modified: ${relativePath} (${result.changes.join(", ")})`,
          filePath: relativePath,
        });

        report.modified.push(relativePath);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        recordOperation(context, {
          type: "error",
          description: `Failed to transform: ${relativePath} - ${message}`,
          filePath: relativePath,
          error: error instanceof Error ? error : new Error(message),
        });

        report.failed.push({ file: relativePath, error: message });

        // Rollback all changes on any failure (safety first)
        await rollbackChanges(fs, backups);
        throw new Error(
          `Transformation failed for ${relativePath}: ${message}`,
          { cause: error },
        );
      }
    }
  }

  return report;
}

/**
 * Rollback all modified files to their original state.
 */
async function rollbackChanges(
  fs: FsExtraModule,
  backups: Map<string, string>,
): Promise<void> {
  for (const [filePath, originalContent] of backups) {
    try {
      await fs.writeFile(filePath, originalContent, "utf-8");
    } catch {
      // Best-effort rollback; log but don't throw
      terminal.debug("Failed to rollback file", filePath);
    }
  }
}

/**
 * Create a TypeScript transformer instance (singleton).
 * Reuses the ts-morph project for performance.
 */
let tsTransformer: TypeScriptTransformer | null = null;

export function getTypeScriptTransformer(): TypeScriptTransformer {
  if (!tsTransformer) {
    tsTransformer = new TypeScriptTransformer();
  }
  return tsTransformer;
}

/**
 * Create an SWC transformer instance.
 */
export function getSwcTransformer(): SwcTransformer {
  return new SwcTransformer();
}

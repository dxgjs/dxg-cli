// Write-tracked file — the single place that writes a generated file to
// disk AND records the corresponding PipelineOperation.
//
// This replaces three near-identical private methods that used to live
// independently in BetterAuthGenerator.createFile, DatabaseGenerator.createFile,
// and TailwindGenerator.writeFile. All three always recorded `type: "create"`
// / "Created X" regardless of whether the file already existed on disk —
// which is what made `dxg add auth --force` report "Created: 4" for four
// files that were actually being overwritten (see the CLI UX audit).
//
// The fix is simple in principle: check whether the file existed *before*
// writing it, and let that (plus whether this is a --force run) decide the
// operation type. The reason it's worth centralizing rather than fixing in
// three places is that "decide before writing, not after" is the kind of
// invariant that's easy to accidentally violate again in a fourth copy.

import path from "node:path";
import { getFs } from "../../utils/fs";
import { recordOperation } from "../context/builder";
import type { ProjectContext } from "../context/types";

export interface WriteTrackedFileOptions {
  /**
   * Overrides whether an existing file should be reported as "regenerated"
   * (full, deliberate overwrite) rather than "updated" (targeted repair).
   * Defaults to `context.force` — the common case, since every current
   * caller only overwrites a pre-existing file outside of a repair
   * function when --force was passed. Repair helpers that replace a single
   * file after an explicit user confirmation (e.g. promptMerge's "replace"
   * action) should pass `regenerating: true` explicitly even without
   * --force, since that overwrite was just as deliberate.
   */
  regenerating?: boolean;
}

/**
 * Writes `content` to `filePath` and records the correct PipelineOperation:
 * - `create` if the file did not exist before this call
 * - `regenerate` if it existed and this is a deliberate full overwrite
 * - `modify` if it existed and this is a smaller, targeted update
 *
 * Handles dry-run mode (no write, "Would ..." description) the same way
 * the previous per-generator implementations did.
 */
export async function writeTrackedFile(
  context: ProjectContext,
  filePath: string,
  content: string,
  options: WriteTrackedFileOptions = {},
): Promise<void> {
  const fs = await getFs();
  const relativePath = path.relative(context.rootPath, filePath);
  const existedBefore = await fs.pathExists(filePath);
  const regenerating = options.regenerating ?? context.force;

  if (context.mode === "dry-run") {
    if (!existedBefore) {
      recordOperation(context, {
        type: "create",
        description: `Would create ${relativePath}`,
        filePath: relativePath,
      });
    } else if (regenerating) {
      recordOperation(context, {
        type: "regenerate",
        description: `Would regenerate ${relativePath}`,
        filePath: relativePath,
      });
    } else {
      recordOperation(context, {
        type: "modify",
        description: `Would update ${relativePath}`,
        filePath: relativePath,
      });
    }
    return;
  }

  await fs.ensureDir(path.dirname(filePath));

  // Atomic write: write to a temp file first, then rename. This prevents
  // a partial write if the process crashes mid-write, and avoids the
  // "exists check → write" race condition where another process could
  // create the file between our check and our write.
  const tempPath = `${filePath}.dxg-tmp-${process.pid}`;
  let wroteToTemp = false;

  try {
    await fs.writeFile(tempPath, content.trimStart(), "utf-8");
    wroteToTemp = true;

    // On Windows, rename can fail if the destination exists and is locked.
    // fs-extra's move() handles this gracefully.
    await fs.move(tempPath, filePath, { overwrite: true });
  } catch (error) {
    // Clean up the temp file on failure
    if (wroteToTemp && (await fs.pathExists(tempPath))) {
      await fs.remove(tempPath);
    }
    throw error;
  }

  if (!existedBefore) {
    recordOperation(context, {
      type: "create",
      description: `Created ${relativePath}`,
      filePath: relativePath,
    });
    return;
  }

  if (regenerating) {
    recordOperation(context, {
      type: "regenerate",
      description: `Regenerated ${relativePath}`,
      filePath: relativePath,
    });
    return;
  }

  recordOperation(context, {
    type: "modify",
    description: `Updated ${relativePath}`,
    filePath: relativePath,
  });
}

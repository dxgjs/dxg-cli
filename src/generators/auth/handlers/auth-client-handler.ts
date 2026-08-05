// Task: auth client file (lib/auth-client.ts).
//
// Always runs (guard "run"): deciding "already configured" requires rendering
// and merging, so there is no cheap precondition. When the merge yields no
// changes the task records a skip — runTasks' ambient scope classifies it.

import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { mergeTS, promptMerge, type MergeDiff } from "../../../core/merge";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "./render";

export function authClientTask(
  paths: AuthPaths,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: "auth-client",
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      const fs = await getFs();
      const rendered = await renderAuthTemplate(
        ctx,
        paths,
        "auth/auth-client.ts.tpl",
        {},
      );

      if (!detection.hasAuthClient) {
        reporter.note("Creating missing auth client...");
        await writeTrackedFile(ctx, detection.authClientPath, rendered);
        return { status: "applied", messages: ["Created lib/auth-client"] };
      }

      const existingContent = await fs.readFile(
        detection.authClientPath,
        "utf-8",
      );

      if (existingContent.trim().length === 0) {
        reporter.note("Replacing empty auth client...");
        await writeTrackedFile(ctx, detection.authClientPath, rendered);
        return { status: "applied", messages: ["Replaced empty lib/auth-client"] };
      }

      const mergeResult = mergeTS(rendered, existingContent, "existing");
      const hasChanges = mergeResult.items.some(
        (i) =>
          i.action === "inject" ||
          i.action === "merged" ||
          i.action === "conflict",
      );

      if (!hasChanges) {
        recordOperation(ctx, {
          type: "skip",
          description: "lib/auth-client already configured",
        });
        return { status: "verified", messages: [] };
      }

      const relPath = path.relative(ctx.rootPath, detection.authClientPath);
      const diff: MergeDiff = {
        missing: mergeResult.items
          .filter((i) => i.action === "inject")
          .map((i) => i.key),
        enriched: mergeResult.items
          .filter((i) => i.action === "merged")
          .map((i) => i.key),
        conflicts: mergeResult.items
          .filter((i) => i.action === "conflict")
          .map((i) => i.key),
        identical: mergeResult.items
          .filter((i) => i.action === "skip")
          .map((i) => i.key),
      };

      const action = await promptMerge(
        relPath,
        diff,
        ctx,
        rendered,
        existingContent,
        { allowReplace: true, allowDiff: true },
      );

      if (action === "merge") {
        await fs.writeFile(detection.authClientPath, mergeResult.output);
        recordOperation(ctx, {
          type: "modify",
          description: `Merged ${relPath}`,
          filePath: relPath,
        });
        return { status: "applied", messages: [`Merged ${relPath}`] };
      }

      if (action === "replace") {
        await writeTrackedFile(ctx, detection.authClientPath, rendered);
        return { status: "applied", messages: [`Replaced ${relPath}`] };
      }

      recordOperation(ctx, {
        type: "skip",
        description: `${relPath} skipped (user chose to keep existing)`,
        filePath: relPath,
        skipReason: "declined",
      });
      return { status: "declined", messages: [] };
    },
  };
}

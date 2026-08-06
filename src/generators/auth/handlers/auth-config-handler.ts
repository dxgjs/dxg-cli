// Task: auth configuration file (lib/auth.ts).
//
// Always runs (guard "run"): deciding "already configured" requires rendering
// the template and running the TS merge, so there is no cheap precondition to
// short-circuit on. When the merge yields no changes the task records a skip —
// runTasks' ambient scope classifies it (out-of-scope on a sub-flag run,
// verified/self-heal on a bare run).
import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { mergeTS, promptMerge, type MergeDiff } from "../../../core/merge";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { ProjectContext } from "../../../core/context/types";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "./render";

export function authConfigTask(
  paths: AuthPaths,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: "auth-config",
    guard: () => "run",
    async apply(detection, { ctx }) {
      const fs = await getFs();
      const rendered = await renderAuthTemplate(
        ctx,
        paths,
        authTemplatePath(ctx),
        authTemplateVars(ctx),
      );

      if (!detection.hasAuthConfig) {
        await writeTrackedFile(ctx, detection.authConfigPath, rendered);
        return { status: "applied", messages: ["Created lib/auth"] };
      }

      const existingContent = await fs.readFile(
        detection.authConfigPath,
        "utf-8",
      );

      if (existingContent.trim().length === 0) {
        await writeTrackedFile(ctx, detection.authConfigPath, rendered);
        return { status: "applied", messages: ["Replaced empty lib/auth"] };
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
          description: "lib/auth already configured",
        });
        return { status: "verified", messages: [] };
      }

      const relPath = path.relative(ctx.rootPath, detection.authConfigPath);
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
        await fs.writeFile(detection.authConfigPath, mergeResult.output);
        recordOperation(ctx, {
          type: "modify",
          description: `Merged ${relPath}`,
          filePath: relPath,
        });
        return { status: "applied", messages: [`Merged ${relPath}`] };
      }

      if (action === "replace") {
        await writeTrackedFile(ctx, detection.authConfigPath, rendered);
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

function authTemplatePath(ctx: ProjectContext): string {
  const config = ctx.config.generators?.auth;
  const dbConfig = ctx.config.generators?.database;
  const orm = config?.orm ?? dbConfig?.orm ?? "prisma";
  return orm === "drizzle"
    ? "auth/auth-drizzle.ts.tpl"
    : "auth/auth-prisma.ts.tpl";
}

function authTemplateVars(ctx: ProjectContext): Record<string, string> {
  const dbConfig = ctx.config.generators?.database;
  const provider = dbConfig?.provider ?? "postgresql";
  // PlanetScale is MySQL-compatible — Better Auth's prismaAdapter expects
  // the underlying datasource provider name, not the vendor name.
  const adapterProvider = provider === "planetscale" ? "mysql" : provider;
  return { databaseProvider: adapterProvider };
}

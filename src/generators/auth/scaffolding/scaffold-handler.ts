// Generic component scaffold handler.
//
// Replaces the hard-coded formComponentTask with a data-driven task factory
// that works for single files or directory trees. Adding a new scaffold becomes
// a registry entry, not a new handler.

import path from "node:path";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { ProjectContext } from "../../../core/context/types";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "../handlers/render";
import type { ComponentScaffold } from "./types";

/**
 * Factory that creates a GeneratorTask for any ComponentScaffold (single file
 * or directory). The task checks existence, writes missing artifacts, and
 * records a skip when the scaffold is already present.
 */
export function scaffoldTask(
  paths: AuthPaths,
  scaffold: ComponentScaffold,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: scaffold.name,
    guard: () => "run",
    async apply(detection, { ctx }) {
      if (scaffold.existsCheck(detection)) {
        const destination =
          scaffold.type === "single-file"
            ? scaffold.destinationPath(detection)
            : `${scaffold.name} scaffold`;
        recordOperation(ctx, {
          type: "skip",
          description: `${scaffold.name} already exists`,
          filePath:
            scaffold.type === "single-file"
              ? path.relative(ctx.rootPath, destination)
              : undefined,
        });
        return { status: "verified", messages: [] };
      }

      if (scaffold.type === "single-file") {
        await writeSingleFile(ctx, paths, scaffold, detection);
        return {
          status: "applied",
          messages: [`Created ${scaffold.name}`],
        };
      } else {
        await writeDirectory(ctx, paths, scaffold, detection);
        return {
          status: "applied",
          messages: [`Created ${scaffold.name} scaffold`],
        };
      }
    },
  };
}

async function writeSingleFile(
  ctx: ProjectContext,
  paths: AuthPaths,
  scaffold: Extract<ComponentScaffold, { type: "single-file" }>,
  detection: BetterAuthDetectionResult,
): Promise<void> {
  const templatePath = resolveLanguageTemplate(ctx, scaffold.templatePath);
  const rendered = await renderAuthTemplate(ctx, paths, templatePath);
  const destination = scaffold.destinationPath(detection);
  await writeTrackedFile(ctx, destination, rendered);
}

async function writeDirectory(
  ctx: ProjectContext,
  paths: AuthPaths,
  scaffold: Extract<ComponentScaffold, { type: "directory" }>,
  detection: BetterAuthDetectionResult,
): Promise<void> {
  for (const entry of scaffold.templates) {
    const templatePath = resolveLanguageTemplate(ctx, entry.templatePath);
    const rendered = await renderAuthTemplate(ctx, paths, templatePath);
    const destination = entry.destinationPath(detection);
    await writeTrackedFile(ctx, destination, rendered);
  }
}

/**
 * Resolve template path based on project language. JavaScript projects get a
 * .jsx.tpl sibling instead of .tsx.tpl when one exists, avoiding SWC's
 * createElement() rewrite that occurs when stripping types from .tsx sources.
 */
function resolveLanguageTemplate(
  ctx: ProjectContext,
  templatePath: string,
): string {
  if (ctx.language === "typescript") return templatePath;

  // For JavaScript, check if a .jsx.tpl variant exists. If the template path
  // is .tsx.tpl and we're generating JavaScript, try .jsx.tpl first.
  if (templatePath.endsWith(".tsx.tpl")) {
    return templatePath.replace(".tsx.tpl", ".jsx.tpl");
  }

  return templatePath;
}

// Generic component scaffold handler.
//
// Replaces the hard-coded formComponentTask with a data-driven task factory
// that works for single files or directory trees. Adding a new scaffold becomes
// a registry entry, not a new handler. Scaffolds are fully autonomous — they
// compute their own paths from ResolvedPaths + ProjectContext.

import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { ProjectContext } from "../../../core/context/types";
import type { ResolvedPaths } from "../../../core/path-resolver";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "../handlers/render";
import type { ComponentScaffold } from "./types";

/**
 * Factory that creates a GeneratorTask for any ComponentScaffold (single file
 * or directory). The task computes the destination path, checks existence,
 * writes missing artifacts, and records a skip when already present.
 */
export function scaffoldTask(
  authPaths: AuthPaths,
  paths: ResolvedPaths,
  scaffold: ComponentScaffold,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: scaffold.name,
    guard: () => "run",
    async apply(_detection, { ctx }) {
      const fs = await getFs();

      if (scaffold.type === "single-file") {
        const destination = scaffold.destinationPath(paths, ctx);
        const exists = await fs.pathExists(destination);

        if (exists) {
          recordOperation(ctx, {
            type: "skip",
            description: `${scaffold.name} already exists`,
            filePath: path.relative(ctx.rootPath, destination),
          });
          return { status: "verified", messages: [] };
        }

        await writeSingleFile(ctx, authPaths, scaffold, destination);
        return {
          status: "applied",
          messages: [`Created ${scaffold.name}`],
        };
      } else {
        // Directory scaffold: check if any template is missing
        const destinations = scaffold.templates.map((t) =>
          t.destinationPath(paths, ctx),
        );
        const existsFlags = await Promise.all(
          destinations.map((d) => fs.pathExists(d)),
        );
        const allExist = existsFlags.every((e) => e);

        if (allExist) {
          recordOperation(ctx, {
            type: "skip",
            description: `${scaffold.name} scaffold already exists`,
          });
          return { status: "verified", messages: [] };
        }

        await writeDirectory(ctx, authPaths, scaffold, destinations);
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
  authPaths: AuthPaths,
  scaffold: Extract<ComponentScaffold, { type: "single-file" }>,
  destination: string,
): Promise<void> {
  const templatePath = resolveLanguageTemplate(ctx, scaffold.templatePath);
  const rendered = await renderAuthTemplate(ctx, authPaths, templatePath);
  await writeTrackedFile(ctx, destination, rendered);
}

async function writeDirectory(
  ctx: ProjectContext,
  authPaths: AuthPaths,
  scaffold: Extract<ComponentScaffold, { type: "directory" }>,
  destinations: string[],
): Promise<void> {
  for (let i = 0; i < scaffold.templates.length; i++) {
    const entry = scaffold.templates[i];
    const destination = destinations[i];
    const templatePath = resolveLanguageTemplate(ctx, entry.templatePath);
    const rendered = await renderAuthTemplate(ctx, authPaths, templatePath);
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

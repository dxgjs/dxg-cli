// Shared template helpers for the auth tasks.
//
// These free functions replace the old `AuthHandler.loadAndRenderTemplate` /
// `AuthHandler.createFile` base-class methods (and the four hand-copied
// duplicates of the same logic across the config/client/route/form handlers).
// A task's `apply` closure calls these directly — no inheritance, no `deps`
// getters.

import path from "node:path";
import type { ProjectContext } from "../../../core/context/types";
import type { ResolvedPaths } from "../../../core/path-resolver";
import {
  TemplateEngine,
  type TemplateVariables,
} from "../../../core/templates/template-engine";

/** The subset of resolved paths every auth task needs to render templates. */
export interface AuthPaths {
  libAlias: string;
  componentsAlias: string;
  useSrcDir: boolean;
}

/** Narrow a full ResolvedPaths (plus the project root) to what tasks render with. */
export function toAuthPaths(
  paths: ResolvedPaths,
  rootPath: string,
): AuthPaths {
  return {
    libAlias: paths.libAlias,
    componentsAlias: paths.componentsAlias,
    useSrcDir: paths.rootDir !== rootPath,
  };
}

/**
 * Loads a template and renders it with the standard auth variable set. Extra
 * per-template variables (e.g. databaseProvider, proxyFunctionName) merge on
 * top and win.
 */
export async function renderAuthTemplate(
  ctx: ProjectContext,
  paths: AuthPaths,
  templatePath: string,
  extraVars: Record<string, string> = {},
): Promise<string> {
  const engine = new TemplateEngine();
  const content = await engine.loadTemplate(templatePath);
  return engine.render(content, buildAuthVariables(ctx, paths, extraVars));
}

function buildAuthVariables(
  ctx: ProjectContext,
  paths: AuthPaths,
  extraVars: Record<string, string>,
): TemplateVariables {
  return {
    projectName: path.basename(ctx.rootPath),
    framework: ctx.framework?.name ?? "next",
    language: ctx.language,
    useSrcDir: paths.useSrcDir,
    libAlias: paths.libAlias,
    componentsAlias: paths.componentsAlias,
    ...extraVars,
  };
}

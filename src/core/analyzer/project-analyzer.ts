// Project analyzer — Aggregates all detectors into a unified project view

import type { ProjectContext } from "../context/types";
import type { ProjectAnalysis } from "./types";
import { NextJsDetector } from "../../detectors/framework/nextjs-detector";
import { LanguageDetector } from "../../detectors/language-detector";
import { detectTailwind } from "../../detectors/features/tailwind-detector";
import { detectShadcn } from "../../detectors/features/shadcn-detector";
import { detectPrisma } from "../../detectors/features/prisma-detector";
import { detectBetterAuth } from "../../detectors/features/better-auth-detector";
import { resolvePaths } from "../path-resolver";

export async function analyzeProject(
  context: ProjectContext,
): Promise<ProjectAnalysis> {
  const paths = await resolvePaths(context);

  const [
    framework,
    language,
    tailwindResult,
    shadcnResult,
    prismaResult,
    authResult,
  ] = await Promise.all([
    detectFramework(context),
    detectLanguage(context),
    detectTailwind(context),
    detectShadcn(context),
    detectPrisma(context),
    detectBetterAuth(context),
  ]);

  return {
    framework,
    language,
    packageManager: {
      name: context.packageManager.name as "npm" | "pnpm" | "yarn" | "bun",
    },
    tailwind: {
      configured: tailwindResult.configured,
      version: (tailwindResult.version as "v3" | "v4") ?? null,
      hasPostCSS: tailwindResult.hasPostCSS ?? false,
      globalCssFile: tailwindResult.globalCssFile ?? null,
    },
    ui: {
      configured: shadcnResult.configured,
      provider: shadcnResult.configured ? "shadcn" : null,
      components: [],
    },
    database: {
      configured: prismaResult.configured,
      orm: prismaResult.configured ? "prisma" : null,
      provider: prismaResult.currentProvider ?? null,
      hasSchema: prismaResult.hasSchema ?? false,
      hasClient: prismaResult.hasClient ?? false,
    },
    auth: {
      configured: authResult.configured,
      provider: authResult.configured ? "better-auth" : null,
      hasAuthConfig: authResult.hasAuthConfig,
      hasAuthClient: authResult.hasAuthClient,
      hasApiRoute: authResult.hasApiRoute,
    },
    structure: {
      hasSrcDir: paths.rootDir !== context.rootPath,
      appDir: paths.appDir,
      libDir: paths.lib,
      componentsDir: paths.components,
      globalCssPath: paths.globalCss,
    },
  };
}

async function detectFramework(context: ProjectContext) {
  // Reuse the framework already detected by the pre-command detection
  // pipeline when available, instead of re-running NextJsDetector from
  // scratch. Besides the wasted fs work, redetecting independently risks
  // this summary silently disagreeing with context.framework elsewhere
  // in the same command run (e.g. doctor's per-check output, which reads
  // context.framework directly) if the two ever diverge.
  if (context.framework) {
    return {
      detected: true,
      name: context.framework.name as "next" | null,
      version: context.framework.version,
      srcDir: context.framework.srcDir ?? ".",
      isTypeScript: context.framework.isTypeScript,
      router: context.framework.router,
      configFiles: context.framework.configFiles,
    };
  }

  const detector = new NextJsDetector();
  const result = await detector.detect(context);

  return {
    detected: result !== null,
    name: (result?.name as "next" | null) ?? null,
    version: result?.version,
    srcDir: result?.srcDir ?? ".",
    isTypeScript: result ? (context.language === "typescript") : false,
    router: "unknown" as "app" | "pages" | "unknown", // We don't have router info from detector, default to unknown
    configFiles: [], // We don't have configFiles from detector, default to empty
  };
}

async function detectLanguage(context: ProjectContext) {
  const detector = new LanguageDetector();
  const result = await detector.detect(context);

  return {
    type: result ?? "typescript",
  };
}

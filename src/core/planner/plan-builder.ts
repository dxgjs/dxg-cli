// Plan builder — Transforms an intent into an executable plan
// Uses ProjectAnalysis to determine what steps are needed

import path from "node:path";
import type { ProjectContext } from "../context/types";
import type { ProjectAnalysis } from "../analyzer/types";
import type { DxgIntent, ProjectPlan } from "./types";
import type { PipelineStep } from "../pipeline/types";
import type { DatabaseProvider as DBProvider } from "../../generators/database/types";
import { analyzeProject } from "../analyzer/project-analyzer";
import { makeDatabaseStep, runDatabaseSetup } from "./steps/database-step";
import { makeTailwindStep } from "./steps/tailwind-step";
import { makeUIStep } from "./steps/ui-step";
import { canPrompt } from "../runtime/capabilities";
import { getFs } from "../../utils/fs";
import { CliError, UserCancelledError } from "../errors";

/**
 * Builds an execution plan for a given intent.
 * The plan respects the dependency order: database -> tailwind -> ui -> auth
 */
export async function buildPlan(
  intent: DxgIntent,
  context: ProjectContext,
): Promise<ProjectPlan> {
  // analyzeProject() runs all detectors in parallel (framework, language,
  // tailwind, shadcn, prisma, auth) — worth it for add-auth/add-ui, which
  // use the result to decide whether Tailwind/UI/database need to be
  // pulled in as dependencies. add-database/add-tailwind don't consult
  // it at all (buildDatabasePlan/buildTailwindPlan take no analysis
  // argument), so skip the work entirely for those instead of running
  // four unrelated detectors and discarding the result.
  switch (intent) {
    case "add-auth": {
      const analysis = await analyzeProject(context);
      return buildAuthPlan(analysis, context);
    }
    case "add-database":
      return buildDatabasePlan();
    case "add-tailwind":
      return buildTailwindPlan();
    case "add-ui": {
      const analysis = await analyzeProject(context);
      return buildUIPlan(analysis);
    }
  }
}

// ═══════════════════════════════════════════
// Auth Plan
// ═══════════════════════════════════════════

function buildAuthPlan(
  analysis: ProjectAnalysis,
  context: ProjectContext,
): ProjectPlan {
  const steps: PipelineStep[] = [];

  // Computed once, at plan time, from analyzeProject()'s snapshot. When the
  // database is already set up, the whole "set up a database" concern must
  // disappear from the plan — not just skip its work internally while its
  // step headers still flash green with database-flavored labels, which is
  // what made `dxg add auth` look like it re-ran `dxg add database`.
  const dbAlreadyConfigured = analysis.database.configured;

  // Shared config resolver for database setup
  const authDbResolveConfig = (ctx: ProjectContext) => {
    const config = ctx.config.generators;
    return {
      orm: config?.auth?.orm ?? config?.database?.orm ?? "prisma",
      provider: config?.database?.provider ?? "postgresql",
      seed: false,
    };
  };

  // Closure variable: resolved once by resolve-database-intent, read by
  // batch-install-deps and install-auth. Guaranteed correct because
  // resolve-database-intent always runs first and throws on any negative
  // outcome — the thrown CliError propagates out of runPipeline (see
  // core/pipeline/runner.ts, which rethrows CliError unchanged), so by
  // the time later steps run, this is either true or the pipeline has
  // already been aborted.
  let willSetUpDatabase = false;

  // 0. Resolve database setup intent BEFORE any install or file write.
  //    This step performs NO side effects — it only decides and, if the
  //    answer is "no", exits the process immediately. Nothing downstream
  //    (batch install, database setup, auth generation) can run before
  //    this decision is made.
  //
  //    When the DB is already configured there is NO decision to make, so
  //    the step records a "skip" (→ dim ○ in the Operation summary instead
  //    of a misleading green ✔ "Determine database setup requirement")
  //    and returns without touching anything.
  steps.push({
    name: "resolve-database-intent",
    description: dbAlreadyConfigured
      ? "Database setup"
      : "Determine database setup requirement",
    skipIf: () => dbAlreadyConfigured,
    execute: async (ctx) => {
      const { detectPrisma } =
        await import("../../detectors/features/prisma-detector");
      const { isConfigured: dbConfigured } = await detectPrisma(ctx);

      if (dbConfigured) {
        willSetUpDatabase = false;
        return;
      }

      if (ctx.force) {
        willSetUpDatabase = true;
        return;
      }

      if (ctx.yes) {
        willSetUpDatabase = true;
        return;
      }

      if (canPrompt(ctx)) {
        const { confirm, isCancel, cancel } = await import("@clack/prompts");
        const shouldSetup = await confirm({
          message: "Better Auth requires a database. Set one up now?",
        });

        if (isCancel(shouldSetup)) {
          cancel("Operation cancelled.");
          throw new UserCancelledError();
        }

        if (!shouldSetup) {
          throw new CliError("Skipping. Run `dxg add database` later.", {
            code: "OPERATION_ABORTED",
          });
        }

        willSetUpDatabase = true;
        return;
      }

      // Non-interactive, unconfigured, no --force: fail immediately, before
      // any install happens.
      throw new CliError(
        "Better Auth requires a database. Run `dxg add database` first, or use --force.",
        { code: "DEPENDENCY_REQUIRED" },
      );
    },
  });

  // 1. Tailwind + shadcn/ui are only relevant when example sign-in/sign-up
  //    pages are requested — they're the only auth artifact that renders UI.
  //    Decided here, once, at plan-construction time (the --examples flag is
  //    already applied to context.config by this point). This keeps the two
  //    steps out of the plan entirely when they're irrelevant, instead of
  //    pushing them unconditionally and having the runner report them as
  //    "Skipped: ... (not required)" — noise for a plain `dxg add auth`.
  const wantsExamplePages =
    context.config.generators?.auth?.examplePages ?? false;

  if (wantsExamplePages) {
    steps.push(
      makeTailwindStep({ asDependency: true, analysis }),
      makeUIStep({ asDependency: true, analysis }),
    );
  }

  // 2. Batch-install dependencies BEFORE any generator runs its file-creation logic.
  //    Collects deps from database (if willSetUpDatabase is true) and Better Auth,
  //    merges them, and installs in a single pass (one pm.install() call for regular
  //    deps, one for dev). After this batch install, package.json will contain all
  //    needed packages, so each generator's own internal installDependencies() call
  //    will skip them naturally (they'll show as "already installed").
  //
  //    When nothing is missing, installDependencies() is never reached and no
  //    install happens — but the step header must not render a green ✔
  //    "Install dependencies for database and auth" anyway, which falsely
  //    implied an install ran. Record a skip op (→ dim ○ in the summary) so
  //    the user sees the step was a no-op because everything was already there.
  steps.push({
    name: "batch-install-deps",
    description: () =>
      willSetUpDatabase
        ? "Install dependencies for database and auth"
        : "Install auth dependencies",
    execute: async (ctx, reporter) => {
      const mergedDeps: import("../../installers/types").Dependency[] = [];

      // Collect database deps only if resolve-database-intent confirmed setup
      if (willSetUpDatabase) {
        const config = authDbResolveConfig(ctx);
        const provider = config.provider ?? "postgresql";
        const { prismaAdapter } =
          await import("../../generators/database/orm/prisma");
        mergedDeps.push(
          ...prismaAdapter.getDependencies(provider as DBProvider),
        );
      }

      // Collect Better Auth deps unless already installed
      const fs = await getFs();
      const packageJsonPath = path.join(ctx.rootPath, "package.json");
      if (await fs.pathExists(packageJsonPath)) {
        const pkg = await fs.readJson(packageJsonPath);
        const installed = {
          ...(pkg.dependencies ?? {}),
          ...(pkg.devDependencies ?? {}),
        };
        if (!installed["better-auth"]) {
          mergedDeps.push({ name: "better-auth", version: "latest" });
        }
      } else {
        mergedDeps.push({ name: "better-auth", version: "latest" });
      }

      // Deduplicate by package name
      const seen = new Set<string>();
      const uniqueDeps = mergedDeps.filter((dep) => {
        if (seen.has(dep.name)) return false;
        seen.add(dep.name);
        return true;
      });

      if (uniqueDeps.length > 0) {
        const { installDependencies } =
          await import("../../installers/dependency-installer");
        await installDependencies(uniqueDeps, ctx, reporter);
      } else if (!ctx.silent) {
        // Nothing to install — record it so the summary shows an honest
        // "Skipped: dependencies already installed" instead of silently
        // green-checking a step that did nothing.
        const { recordOperation } = await import("../context/builder");
        recordOperation(ctx, {
          type: "skip",
          description: "Dependencies already installed",
        });
      }
    },
  });

  // 3. Install + generate auth. Database setup intent is already resolved
  //    by resolve-database-intent (step 0) — no need to re-prompt or re-check.
  steps.push({
    name: "install-auth",
    description: () =>
      willSetUpDatabase
        ? "Install and configure database and Better Auth"
        : "Install and configure Better Auth",
    execute: async (ctx, reporter) => {
      if (willSetUpDatabase) {
        await runDatabaseSetup(ctx, reporter, authDbResolveConfig);
      }

      const { BetterAuthGenerator } =
        await import("../../generators/auth/better-auth-generator");
      const gen = new BetterAuthGenerator();
      await gen.generate(ctx, reporter);
    },
  });

  return { name: "add-auth", intent: "add-auth", steps };
}

// ═══════════════════════════════════════════
// Database Plan
// ═══════════════════════════════════════════

function buildDatabasePlan(): ProjectPlan {
  return {
    name: "add-database",
    intent: "add-database",
    steps: [makeDatabaseStep()],
  };
}

// ═══════════════════════════════════════════
// Tailwind Plan
// ═══════════════════════════════════════════

function buildTailwindPlan(): ProjectPlan {
  return {
    name: "add-tailwind",
    intent: "add-tailwind",
    steps: [makeTailwindStep()],
  };
}

// ═══════════════════════════════════════════
// UI Plan
// ═══════════════════════════════════════════

function buildUIPlan(analysis: ProjectAnalysis): ProjectPlan {
  return {
    name: "add-ui",
    intent: "add-ui",
    steps: [makeTailwindStep({ asDependency: true, analysis }), makeUIStep()],
  };
}

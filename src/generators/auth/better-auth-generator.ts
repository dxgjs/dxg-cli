// Better Auth generator — orchestrator.
//
// Assembles the auth artifacts as GeneratorTasks and drives them through
// `runTasks`, which is the single place that classifies a satisfied
// precondition as an out-of-scope skip (hidden) or a verified self-heal skip
// (shown). Base tasks (deps, config, client, api route, env, scripts) are
// tagged "precondition" only when a sub-flag (--examples / --proxy) drove the
// run — so a repeat sub-flag command surfaces only the flag's own work. A bare
// `dxg add auth` leaves them "primary", keeping their self-heal skips visible.
import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";
import type { GeneratorTask } from "../../core/task/types";
import { runTasks } from "../../core/task/run-tasks";
import { installDependencies } from "../../installers/dependency-installer";
import type { Dependency } from "../../installers/types";
import { resolvePaths } from "../../core/path-resolver";
import {
  detectBetterAuth,
  type BetterAuthDetectionResult,
} from "../../detectors/features/better-auth-detector";
import { addAuthScripts } from "./scripts";
import {
  authConfigTask,
  authClientTask,
  apiRouteTask,
  envTask,
  routeProtectionTask,
  toAuthPaths,
} from "./handlers";
import {
  BETTER_AUTH_SCAFFOLDS,
  scaffoldTask,
  collectShadcnRequirements,
  collectNpmDependencies,
} from "./scaffolding";

const BETTER_AUTH_DEPENDENCIES = [{ name: "better-auth", version: "latest" }];

type AuthTask = GeneratorTask<BetterAuthDetectionResult>;

export class BetterAuthGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    reporter.note("Checking existing Better Auth installation...");

    const detection = await detectBetterAuth(context, reporter);

    if (detection.hasDependencies) {
      reporter.note("Better Auth detected.");
      reporter.note("Verifying configuration...");
    } else {
      reporter.note("No Better Auth installation detected.");
      reporter.note("Installing Better Auth...");
    }

    const resolved = await resolvePaths(context);
    const authPaths = toAuthPaths(resolved, context.rootPath);

    const wantsExamples = this.wantsExamplePages(context);
    const wantsProxy = this.wantsRouteProtection(context);
    const subflag = wantsExamples || wantsProxy;

    // On a sub-flag run the base setup belongs to the parent `dxg add auth`;
    // its skips are out-of-scope. Bare runs keep the base "primary" so the
    // honest self-heal skips stay visible.
    const baseRole: AuthTask["role"] = subflag ? "precondition" : "primary";
    const asBase = (task: AuthTask): AuthTask => ({ ...task, role: baseRole });

    const tasks: AuthTask[] = [
      asBase(installDepsTask),
      asBase(authConfigTask(authPaths)),
      asBase(authClientTask(authPaths)),
      asBase(apiRouteTask(authPaths)),
      asBase(envTask()),
    ];

    if (wantsExamples) {
      const scaffolds = [
        BETTER_AUTH_SCAFFOLDS["sign-in-form"],
        BETTER_AUTH_SCAFFOLDS["sign-up-form"],
      ];

      // Install npm dependencies required by the scaffolds (if any)
      const npmDeps = collectNpmDependencies(scaffolds);
      if (npmDeps.length > 0) {
        tasks.push(npmDependenciesTask(npmDeps));
      }

      // Render the scaffold templates
      for (const scaffold of scaffolds) {
        tasks.push(scaffoldTask(authPaths, resolved, scaffold));
      }

      // Install shadcn/ui components required by the scaffolds
      tasks.push(
        shadcnComponentsTask(collectShadcnRequirements(scaffolds)),
      );
    }

    if (wantsProxy) {
      tasks.push(routeProtectionTask(resolved));
    }

    // Scripts are base precondition too — kept last so the op order matches the
    // previous orchestrator (base → forms → proxy → scripts).
    tasks.push(asBase(authScriptsTask));

    await runTasks(tasks, detection, { ctx: context, reporter });
  }

  private wantsExamplePages(context: ProjectContext): boolean {
    return context.config.generators?.auth?.examplePages ?? false;
  }

  private wantsRouteProtection(context: ProjectContext): boolean {
    return context.config.generators?.auth?.routeProtection ?? false;
  }
}

// ── Generator-glue tasks (install, scripts, shadcn) ────────────────────────
// These wrap existing shared primitives so the whole flow is one task list.

const installDepsTask: AuthTask = {
  name: "install-deps",
  guard: () => "run",
  async apply(_detection, { ctx, reporter }) {
    await installDependencies(BETTER_AUTH_DEPENDENCIES, ctx, reporter);
    return { status: "applied", messages: [] };
  },
};

const authScriptsTask: AuthTask = {
  name: "auth-scripts",
  guard: () => "run",
  // addAuthScripts is idempotent and records its own honest skip when the
  // scripts already exist — no "Adding scripts..." note, which would otherwise
  // print on every re-run against a configured project.
  async apply(_detection, { ctx }) {
    await addAuthScripts(ctx);
    return { status: "applied", messages: [] };
  },
};

/**
 * Factory that creates a shadcn components task for the given requirements.
 * Deduplicates and installs all shadcn/ui components needed by the scaffolds.
 */
function shadcnComponentsTask(requirements: string[]): AuthTask {
  return {
    name: "shadcn-components",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      const { installShadcnComponents } = await import(
        "../ui/shadcn-components"
      );
      await installShadcnComponents(requirements, ctx, reporter);
      return { status: "applied", messages: [] };
    },
  };
}

/**
 * Factory that creates an npm dependencies task for the given requirements.
 * Installs npm packages needed by the scaffolds (e.g. a chart component scaffold
 * might require recharts, a date-picker might require date-fns).
 */
function npmDependenciesTask(dependencies: Dependency[]): AuthTask {
  return {
    name: "npm-dependencies",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      await installDependencies(dependencies, ctx, reporter);
      return { status: "applied", messages: [] };
    },
  };
}

// Better Auth generator — Orchestrator
// Delegates all file-creation logic to handler classes. The handlers were
// extracted to `handlers/` to keep this file under ~150 lines; each handler
// owns its own logic for one auth artifact (config, client, route, env, forms,
// proxy, route protection scripts).
import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";
import { withSkipScope } from "../../core/context/builder";
import { installDependencies } from "../../installers/dependency-installer";
import { resolvePaths } from "../../core/path-resolver";
import {
  detectBetterAuth,
  type BetterAuthDetectionResult,
} from "../../detectors/features/better-auth-detector";
import { addAuthScripts } from "./scripts";
import { AuthConfigHandler } from "./handlers/auth-config-handler";
import { AuthClientHandler } from "./handlers/auth-client-handler";
import { ApiRouteHandler } from "./handlers/api-route-handler";
import { EnvHandler } from "./handlers/env-handler";
import { FormComponentHandler } from "./handlers/form-component-handler";
import { RouteProtectionHandler } from "./handlers/route-protection-handler";

const BETTER_AUTH_DEPENDENCIES = [{ name: "better-auth", version: "latest" }];

export class BetterAuthGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    const detection = await detectBetterAuth(context, reporter);

    reporter.note(
      detection.hasDependencies
        ? "Better Auth detected. Verifying configuration..."
        : "No Better Auth installation detected. Installing...",
    );

    // When a sub-flag (--examples / --proxy) drove this run on an
    // already-configured project, the base install came from the earlier
    // `dxg add auth`. Its dependency skip is out-of-scope for a sub-flag run.
    // Bare `dxg add auth` leaves the scope undefined so its skips stay visible.
    await this.scopedBase(context, () =>
      installDependencies(BETTER_AUTH_DEPENDENCIES, context, reporter),
    );

    if (context.force && detection.hasDependencies) {
      await this.forceRegenerate(context, reporter, detection);
    } else {
      await this.repair(context, reporter, detection);
    }
  }

  /**
   * Runs `fn` with base-precondition skips marked out-of-scope when a sub-flag
   * (--examples / --proxy) drove the run — so a repeat sub-flag command on a
   * configured project surfaces only the flag's own work. A no-op wrapper
   * otherwise (bare `dxg add auth` keeps its self-heal skips visible).
   */
  private scopedBase<T>(
    context: ProjectContext,
    fn: () => Promise<T>,
  ): Promise<T> {
    const subflagScope =
      this.wantsExamplePages(context) || this.wantsRouteProtection(context);
    return subflagScope
      ? withSkipScope(context, "out-of-scope", fn)
      : fn();
  }

  private async forceRegenerate(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<void> {
    await this.repair(context, reporter, detection);
  }

  private async repair(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string[]> {
    const repairs: string[] = [];

    // Base handlers (config, client, api route, env) are preconditions the
    // parent `dxg add auth` set up. Under a sub-flag run their "already exists"
    // skips are out-of-scope; the flag's own work below is recorded outside
    // this scope so it stays visible.
    await this.scopedBase(context, async () => {
      const authConfigMsg = await this.runAuthConfig(
        context,
        reporter,
        detection,
      );
      if (authConfigMsg) repairs.push(authConfigMsg);

      const authClientMsg = await this.runAuthClient(
        context,
        reporter,
        detection,
      );
      if (authClientMsg) repairs.push(authClientMsg);

      const apiRouteMsg = await this.runApiRoute(context, reporter, detection);
      if (apiRouteMsg) repairs.push(apiRouteMsg);

      const envMsg = await this.runEnv(context, reporter, detection);
      if (envMsg) repairs.push(envMsg);
    });

    if (this.wantsExamplePages(context)) {
      const signInMsg = await this.runForm(
        context,
        reporter,
        detection,
        "sign-in-form",
      );
      if (signInMsg) repairs.push(signInMsg);
      const signUpMsg = await this.runForm(
        context,
        reporter,
        detection,
        "sign-up-form",
      );
      if (signUpMsg) repairs.push(signUpMsg);
      await this.installShadcnComponentsForAuth(context, reporter);
    }

    if (this.wantsRouteProtection(context)) {
      const routeMsg = await this.runRouteProtection(
        context,
        reporter,
        detection,
      );
      if (routeMsg) repairs.push(routeMsg);
    }

    // No "Adding scripts..." note here: addAuthScripts is idempotent and
    // records an honest skip when the scripts already exist. Narrating it
    // unconditionally would print "Adding scripts to package.json..." on
    // every `dxg add auth --examples/--proxy` re-run against a configured
    // project. (DatabaseGenerator.repair omits the same note for the same
    // reason; the note lives only in the fresh-install / force paths.)
    // Scoped as base: on a sub-flag run its "already configured" skip is
    // out-of-scope noise.
    await this.scopedBase(context, () => addAuthScripts(context));

    return repairs;
  }

  // ═══════════════════════════════════════════════════════
  // Orchestrators: delegate to dedicated handler classes
  // ═══════════════════════════════════════════════════════

  private async runAuthConfig(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string | null> {
    const paths = await resolvePaths(context);
    const handler = new AuthConfigHandler({
      context,
      reporter,
      detection,
      libAlias: paths.libAlias,
      useSrcDir: paths.rootDir !== context.rootPath,
    });
    return handler.execute();
  }

  private async runAuthClient(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string | null> {
    const paths = await resolvePaths(context);
    const handler = new AuthClientHandler({
      context,
      reporter,
      detection,
      libAlias: paths.libAlias,
      useSrcDir: paths.rootDir !== context.rootPath,
    });
    return handler.execute();
  }

  private async runApiRoute(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string | null> {
    const handler = new ApiRouteHandler({ context, reporter, detection });
    return handler.execute();
  }

  private async runEnv(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string | null> {
    const paths = await resolvePaths(context);
    const handler = new EnvHandler({
      context,
      reporter,
      detection,
      paths,
    });
    return handler.execute();
  }

  private async runForm(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
    formName: "sign-in-form" | "sign-up-form",
  ): Promise<string | null> {
    const paths = await resolvePaths(context);
    const handler = new FormComponentHandler({
      context,
      reporter,
      detection,
      formName,
      libAlias: paths.libAlias,
      useSrcDir: paths.rootDir !== context.rootPath,
    });
    return handler.execute();
  }

  private async runRouteProtection(
    context: ProjectContext,
    reporter: StepReporter,
    detection: BetterAuthDetectionResult,
  ): Promise<string | null> {
    const paths = await resolvePaths(context);
    const handler = new RouteProtectionHandler({
      context,
      reporter,
      detection,
      paths,
    });
    return handler.execute();
  }

  private async installShadcnComponentsForAuth(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    const { installShadcnComponents } = await import("../ui/shadcn-components");
    const { BETTER_AUTH_SHADCN_REQUIREMENTS } =
      await import("./shadcn-requirements");

    const defaultFormComponents = new Set<string>();
    for (const form of ["sign-in-form", "sign-up-form"]) {
      const comps = BETTER_AUTH_SHADCN_REQUIREMENTS[form];
      if (comps) for (const comp of comps) defaultFormComponents.add(comp);
    }

    await installShadcnComponents(
      Array.from(defaultFormComponents),
      context,
      reporter,
    );
  }

  private wantsExamplePages(context: ProjectContext): boolean {
    return context.config.generators?.auth?.examplePages ?? false;
  }

  private wantsRouteProtection(context: ProjectContext): boolean {
    return context.config.generators?.auth?.routeProtection ?? false;
  }
}

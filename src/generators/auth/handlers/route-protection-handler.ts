// Task: route protection (proxy/middleware + auth-routes + route scanner).
//
// This is the --proxy flag's own work, so role stays "primary": each artifact's
// "already exists" skip is the user's requested self-heal and stays visible.
// One task owns the whole multi-file unit; its `created` accumulator gates the
// one-off initial scan (a repeat --proxy where everything is present skips the
// re-scan). The package.json scripts, formerly a hand-rolled ledger, now go
// through the shared `addPackageScripts` primitive.

import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import { addPackageScripts } from "../../../core/package-json/scripts";
import { installDependencies } from "../../../installers/dependency-installer";
import { PackageManagerService } from "../../../services/package-manager/package-manager-service";
import type { PackageManager } from "../../../services/package-manager/types";
import type { ProjectContext } from "../../../core/context/types";
import type { ResolvedPaths } from "../../../core/path-resolver";
import type { StepReporter } from "../../../core/pipeline/reporter";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { resolveProxyFunctionName } from "../conventions";
import { CliError } from "../../../core/errors";
import { renderAuthTemplate, toAuthPaths } from "./render";

export function routeProtectionTask(
  resolved: ResolvedPaths,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: "route-protection",
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      const authPaths = toAuthPaths(resolved, ctx.rootPath);
      const proxyFunctionName = resolveProxyFunctionName(ctx);
      const appDirRelative = path.relative(ctx.rootPath, resolved.appDir);
      const outputDirRelative = path.relative(ctx.rootPath, resolved.lib);

      // Track whether any artifact was actually written this run. Each file is
      // guarded by its own detection flag so a repeat `dxg add auth --proxy`
      // skips silently instead of re-narrating "Creating ..." and overwriting.
      let created = false;

      if (detection.hasProxyFile) {
        recordOperation(ctx, {
          type: "skip",
          description: `${path.basename(detection.proxyFilePath)} already exists`,
        });
      } else {
        reporter.note(
          `Creating ${path.basename(detection.proxyFilePath)}...`,
        );
        await writeTrackedFile(
          ctx,
          detection.proxyFilePath,
          await renderAuthTemplate(ctx, authPaths, "auth/proxy.ts.tpl", {
            proxyFunctionName,
            appDirRelative,
            outputDirRelative,
          }),
        );
        created = true;
      }

      if (detection.hasAuthRoutes) {
        recordOperation(ctx, {
          type: "skip",
          description: `${path.basename(detection.authRoutesPath)} already exists`,
        });
      } else {
        reporter.note(
          `Creating ${path.basename(detection.authRoutesPath)}...`,
        );
        await writeTrackedFile(
          ctx,
          detection.authRoutesPath,
          await renderAuthTemplate(ctx, authPaths, "auth/auth-routes.ts.tpl"),
        );
        created = true;
      }

      if (detection.hasGenerateRoutes) {
        recordOperation(ctx, {
          type: "skip",
          description: `${path.basename(detection.generateRoutesPath)} already exists`,
        });
      } else {
        reporter.note(
          `Creating ${path.basename(detection.generateRoutesPath)}...`,
        );
        await writeTrackedFile(
          ctx,
          detection.generateRoutesPath,
          await renderAuthTemplate(ctx, authPaths, "auth/generate-routes.ts.tpl", {
            appDirRelative,
            outputDirRelative,
          }),
        );
        created = true;
      }

      await addRouteProtectionScripts(ctx, reporter, detection);

      // Run the scanner once to produce generated-routes.ts — only when an
      // artifact was just created. On a repeat --proxy where everything was
      // present, generated-routes.ts is already up to date and a re-scan is
      // redundant work + noise.
      if (!created) {
        recordOperation(ctx, {
          type: "skip",
          description: "Route protection already configured",
        });
        return { status: "verified", messages: [] };
      }

      if (ctx.mode !== "dry-run") {
        reporter.note("Running initial route scan...");
        try {
          const relativePath = path.relative(
            ctx.rootPath,
            detection.generateRoutesPath,
          );
          const safeRelativePath = assertSafeRelativePath(relativePath);
          const pmService = new PackageManagerService();
          await pmService.execute(["tsx", safeRelativePath], {
            cwd: ctx.rootPath,
            packageManager: ctx.packageManager.name,
            // tsx was just installed as a devDependency — run the local binary
            // instead of a dlx/npx registry fetch.
            local: true,
          });
          recordOperation(ctx, {
            type: "create",
            description: "Ran initial route scan (generated-routes.ts)",
          });
        } catch {
          reporter.warn(
            "Initial route scan failed. Run `npm run routes:generate` manually.",
          );
        }
      }

      return { status: "applied", messages: ["Route protection configured"] };
    },
  };
}

async function addRouteProtectionScripts(
  ctx: ProjectContext,
  reporter: StepReporter,
  detection: BetterAuthDetectionResult,
): Promise<void> {
  const fs = await getFs();
  const packageJsonPath = path.join(ctx.rootPath, "package.json");
  let packageJson = await fs.readJson(packageJsonPath);

  // Ensure tsx is available before persisting scripts that invoke it.
  if (!packageJson.devDependencies?.tsx && !packageJson.dependencies?.tsx) {
    await installDependencies(
      [{ name: "tsx", version: "latest", dev: true }],
      ctx,
      reporter,
    );
    packageJson = await fs.readJson(packageJsonPath);
  }

  const generateRoutesRel = path.relative(
    ctx.rootPath,
    detection.generateRoutesPath,
  );
  const pm = ctx.packageManager.name;
  const runner =
    pm === "bun" ? "bun run" : pm === "yarn" ? "yarn" : `${pm} run`;

  // Build the scripts to add. The pre<script> hooks are wired only when their
  // target lifecycle script exists — addPackageScripts then skips any that are
  // already present, so an existing routes:generate/predev/prebuild is left
  // untouched (and reported as "already configured" when nothing is new).
  const scripts: Record<string, string> = {
    "routes:generate": buildScannerCommand(generateRoutesRel, pm),
  };
  const existing = packageJson.scripts ?? {};
  if (existing.dev && !existing.predev) {
    scripts.predev = `${runner} routes:generate`;
  }
  if (existing.build && !existing.prebuild) {
    scripts.prebuild = `${runner} routes:generate`;
  }

  await addPackageScripts(ctx, { label: "Route protection", scripts });
}

/** Build the scanner command using the package-manager execute convention. */
function buildScannerCommand(
  relativePath: string,
  pm: PackageManager,
): string {
  const safeRel = assertSafeRelativePath(relativePath);
  // tsx is installed as a project devDependency, so the persisted script runs
  // the local binary — pnpm exec / yarn / bunx / npx — rather than re-resolving
  // it via dlx on every dev/build.
  return new PackageManagerService()
    .buildLocalExecuteArgs(["tsx", safeRel], pm)
    .join(" ");
}

/**
 * Validates that a path relative to the project root is safe to pass to a child
 * process: no absolute paths, no parent-directory escapes, and no characters
 * with shell meaning.
 */
function assertSafeRelativePath(relativePath: string): string {
  if (
    path.isAbsolute(relativePath) ||
    relativePath.split(/[/\\]/).includes("..") ||
    /[;&|"'`$<>]/.test(relativePath)
  ) {
    throw new CliError(
      `Refusing to execute script outside the project root: "${relativePath}"`,
      { code: "UNSAFE_PATH" },
    );
  }
  return relativePath;
}

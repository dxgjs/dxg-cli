/**
 * Dependency installer — installs packages via the detected package manager.
 *
 * Features:
 * - Batch installs (single pm call)
 * - Dry-run preview
 * - Individual operation tracking
 * - Warns on pinned versions
 */

import path from "node:path";
import type { ProjectContext } from "../core/context/types";
import { recordOperation } from "../core/context/builder";
import type { Dependency, InstallResult } from "./types";
import { PackageManagerService } from "../services/package-manager/package-manager-service";
import { getFs } from "../utils/fs";
import type { StepReporter } from "../core/pipeline/reporter";
import { terminal } from "../core/terminal";

// Callers that haven't been migrated to pass a StepReporter yet (currently
// only the ORM adapter layer under generators/database/orm/**) fall back to
// this — same always-visible console output this function had before the
// reporter existed, so they see zero behavior change until they're migrated.
const consoleFallbackReporter: StepReporter = {
  note: (message) => terminal.verbose(message),
  warn: (message) => terminal.warning(message),
};

/**
 * Installs the given dependencies using the detected package manager.
 *
 * @param dependencies - Packages to install ({name, version?, tag?, dev?})
 * @param context - Project context (cwd, package manager, mode)
 * @param reporter - Step reporter for progress (optional)
 * @returns Install result with installed/skipped/failed lists
 * @throws Error if package.json is missing or installation fails
 *
 * @example
 * ```ts
 * const result = await installDependencies(
 *   [{ name: "react", version: "18.3.0" }, { name: "vitest", dev: true }],
 *   ctx,
 *   reporter
 * );
 * // result.installed === [{name: "react"...}, {name: "vitest"...}]
 * ```
 */
export async function installDependencies(
  dependencies: Dependency[],
  context: ProjectContext,
  reporter: StepReporter = consoleFallbackReporter,
): Promise<InstallResult> {
  const result: InstallResult = {
    installed: [],
    skipped: [],
    failed: [],
  };

  const fs = await getFs();
  const packageJsonPath = path.join(context.rootPath, "package.json");

  if (!(await fs.pathExists(packageJsonPath))) {
    throw new Error(
      "No package.json found. Run this command in a project directory.",
    );
  }

  const packageJson = await fs.readJson(packageJsonPath);
  const installedDeps = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };

  const toInstall: Dependency[] = [];

  for (const dep of dependencies) {
    if (installedDeps[dep.name]) {
      result.skipped.push(dep);
      recordOperation(context, {
        type: "skip",
        description: `${dep.name}${dep.dev ? " (dev)" : ""} already installed`,
      });
    } else {
      toInstall.push(dep);
    }
  }

  if (toInstall.length === 0) {
    return result;
  }

  // Warn about pinned versions being installed.
  // A dep is only "pinned" if it targets a SPECIFIC version/tag. The dist-tag
  // "latest" is the default floating target — treating it as pinned produced
  // the nonsensical warning "Installing pinned versions (not latest): foo@latest".
  const isPinnedTarget = (target?: string) => !!target && target !== "latest";
  const pinnedDeps = toInstall.filter(
    (d) => isPinnedTarget(d.version) || isPinnedTarget(d.tag),
  );

  if (pinnedDeps.length > 0 && !context.silent) {
    const pinnedList = pinnedDeps
      .map((d) => `${d.name}@${d.version ?? d.tag}`)
      .join(", ");
    reporter.warn(`Installing pinned versions (not latest): ${pinnedList}`);
  }

  const regularDeps = toInstall.filter((dep) => !dep.dev);
  const devDeps = toInstall.filter((dep) => dep.dev);

  reporter.note(
    `Installing ${toInstall.length > 1 ? "dependencies" : "dependency"}...`,
  );

  const pm = new PackageManagerService();

  try {
    if (regularDeps.length > 0) {
      const packageSpecs = regularDeps.map(formatDependencySpec);

      if (context.mode === "dry-run") {
        for (const dep of regularDeps) {
          recordOperation(context, {
            type: "install",
            description: `Would install ${dep.name}`,
          });
        }
      } else {
        await pm.install(packageSpecs, {
          cwd: context.rootPath,
          packageManager: context.packageManager.name,
        });
        for (const dep of regularDeps) {
          recordOperation(context, {
            type: "install",
            description: `Installed ${dep.name}`,
          });
        }
      }

      result.installed.push(...regularDeps);
    }

    if (devDeps.length > 0) {
      const packageSpecs = devDeps.map(formatDependencySpec);

      if (context.mode === "dry-run") {
        for (const dep of devDeps) {
          recordOperation(context, {
            type: "install",
            description: `Would install ${dep.name} (dev)`,
          });
        }
      } else {
        await pm.install(packageSpecs, {
          cwd: context.rootPath,
          dev: true,
          packageManager: context.packageManager.name,
        });
        for (const dep of devDeps) {
          recordOperation(context, {
            type: "install",
            description: `Installed ${dep.name} (dev)`,
          });
        }
      }

      result.installed.push(...devDeps);
    }

    reporter.note(`${result.installed.length} package(s) installed`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    for (const dep of toInstall) {
      result.failed.push({ dependency: dep, error: message });
    }

    // Deliberately no reporter.warn() here: this error is about to
    // propagate out of the function and be shown exactly once, either by
    // the pipeline runner's spinner.fail() (normal mode) or by the
    // top-level error handler (silent mode) — see runner.ts. Printing it
    // here too used to mean the same (often very long, raw package-manager
    // output) message appeared three times across three layers for a
    // single failure (audit U3).
    throw new Error(`Failed to install dependencies: ${message}`, {
      cause: error,
    });
  }

  return result;
}

function formatDependencySpec(dep: Dependency): string {
  if (dep.tag) {
    return `${dep.name}@${dep.tag}`;
  }
  if (dep.version) {
    return `${dep.name}@${dep.version}`;
  }
  return dep.name;
}

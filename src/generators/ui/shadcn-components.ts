// shadcn/ui component installer
// Installs shadcn/ui components using the official CLI
// Pre-filters already-existing components to avoid redundant prompts

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { recordOperation } from "../../core/context/builder";
import { detectShadcn } from "../../detectors/features/shadcn-detector";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { getFs } from "../../utils/fs";
import { resolvePaths } from "../../core/path-resolver";
import type { StepReporter } from "../../core/pipeline/reporter";

/**
 * Resolve the shadcn/ui components directory from components.json's aliases.ui,
 * falling back to DXG's resolved components path.
 */
async function resolveUiDir(context: ProjectContext): Promise<string> {
  const fs = await getFs();
  const componentsJsonPath = path.join(context.rootPath, "components.json");

  try {
    if (await fs.pathExists(componentsJsonPath)) {
      const raw = await fs.readFile(componentsJsonPath, "utf-8");
      const config = JSON.parse(raw);
      if (config.aliases?.ui) {
        const alias = config.aliases.ui as string;
        // If it's a path alias like "@/components/ui", resolve it relative to root
        const relativePath = alias.replace(/^@\//, "");
        const resolved = path.join(context.rootPath, relativePath);
        if (await fs.pathExists(resolved)) {
          return resolved;
        }
      }
    }
  } catch {
    // Fall through to default
  }

  // Fallback: use DXG's resolved components/ui path
  const paths = await resolvePaths(context);
  return paths.ui;
}

/**
 * Install shadcn/ui components using the detected package manager.
 * Pre-filters already-existing components to avoid triggering shadcn CLI prompts.
 */
export async function installShadcnComponents(
  components: string[],
  context: ProjectContext,
  reporter: StepReporter,
): Promise<void> {
  if (components.length === 0) return;

  const detection = await detectShadcn(context);

  if (!detection.configured) {
    reporter.warn(
      "shadcn/ui not initialized. Skipping component installation. " +
        "Run 'dxg add ui' to initialize shadcn/ui.",
    );
    return;
  }

  // Resolve the UI components directory and filter out already-existing components
  const uiDir = await resolveUiDir(context);
  const fs = await getFs();

  const missing: string[] = [];
  const existing: string[] = [];

  const ext = context.language === "typescript" ? "tsx" : "jsx";

  for (const comp of components) {
    const compPath = path.join(uiDir, `${comp}.${ext}`);
    if (await fs.pathExists(compPath)) {
      existing.push(comp);
    } else {
      missing.push(comp);
    }
  }

  // Record skip operations for already-existing components
  for (const comp of existing) {
    if (context.mode === "dry-run") {
      recordOperation(context, {
        type: "skip",
        description: `Would skip ${comp} (shadcn/ui)`,
      });
    } else {
      recordOperation(context, {
        type: "skip",
        description: `${comp} (shadcn/ui) already exists`,
      });
    }
  }

  // If nothing is missing, skip the CLI call entirely
  if (missing.length === 0) {
    return;
  }

  reporter.note("Installing shadcn/ui components...");

  if (context.mode === "dry-run") {
    for (const comp of missing) {
      recordOperation(context, {
        type: "install",
        description: `Would install ${comp} (shadcn/ui)`,
      });
    }
    return;
  }

  try {
    const pm = new PackageManagerService();
    await pm.execute(["shadcn@latest", "add", ...missing], {
      cwd: context.rootPath,
      timeout: 60_000, // shadcn add should be near-instant when components are
      // pre-filtered (Task 1 of the idempotent-filtering fix);
      // a hang past 60s means an unexpected prompt appeared.
      packageManager: context.packageManager.name,
    });

    for (const comp of missing) {
      recordOperation(context, {
        type: "install",
        description: `Installed ${comp} (shadcn/ui)`,
      });
    }
  } catch (error) {
    // Re-throw unchanged: the pipeline runner already prefixes this with
    // "Pipeline step X failed: " and error.message already describes the
    // underlying command failure (see PackageManagerService.wrapExecError)
    // — an extra "Failed to install..." layer here just restates that.
    throw error instanceof Error ? error : new Error(String(error));
  }
}

// shadcn/ui detector
// Checks if shadcn/ui is already initialized via components.json

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { getFs } from "../../utils/fs";

export interface ShadcnDetectionResult {
  configured: boolean;
  configPath: string | null;
}

/**
 * Detects the state of shadcn/ui in the project.
 * shadcn/ui is considered configured if components.json exists.
 */
export async function detectShadcn(
  context: ProjectContext,
): Promise<ShadcnDetectionResult> {
  const fs = await getFs();

  const result: ShadcnDetectionResult = {
    configured: false,
    configPath: null,
  };

  const configPath = path.join(context.rootPath, "components.json");

  if (await fs.pathExists(configPath)) {
    result.configured = true;
    result.configPath = "components.json";
  }

  return result;
}

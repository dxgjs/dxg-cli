// Configuration loading and validation
// Uses cosmiconfig for discovery, zod for validation, deepmerge for composition

import { cosmiconfig } from "cosmiconfig";
import deepmerge from "deepmerge";
import { dxgConfigSchema, type ValidatedDxgConfig } from "./schema";
import { defaultConfig } from "./defaults";

const MODULE_NAME = "dxg";

/**
 * Load and validate DXG configuration from the project.
 *
 * Discovery order:
 * 1. dxg.config.ts (or .js, .mjs, .cjs)
 * 2. .dxgrc (JSON or YAML)
 * 3. .dxgrc.json
 * 4. .dxgrc.yaml / .dxgrc.yml
 * 5. dxg property in package.json
 */
export async function loadConfig(): Promise<ValidatedDxgConfig> {
  const explorer = cosmiconfig(MODULE_NAME, {
    searchPlaces: [
      "dxg.config.ts",
      "dxg.config.js",
      "dxg.config.mjs",
      "dxg.config.cjs",
      ".dxgrc",
      ".dxgrc.json",
      ".dxgrc.yaml",
      ".dxgrc.yml",
      "package.json",
    ],
  });

  const result = await explorer.search();

  if (!result || result.isEmpty) {
    return defaultConfig;
  }

  const userConfig = result.config;

  // Deep merge defaults with user config
  // User values take precedence over defaults
  const merged = deepmerge(defaultConfig, userConfig, {
    // Arrays should be replaced, not merged
    arrayMerge: (_destinationArray, sourceArray) => sourceArray,
  });

  // Validate the merged configuration
  const parsed = dxgConfigSchema.safeParse(merged);

  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid DXG configuration found in ${result.filepath}:\n${issues}`,
    );
  }

  return parsed.data;
}

// DefineConfig helper
// Provides type-safe configuration for dxg.config.ts

import type { DxgConfig } from "./types";

/**
 * Type-safe helper to define DXG configuration.
 * Use in dxg.config.ts at the root of your project.
 *
 * @example
 * ```ts
 * import { defineConfig } from "@dxgjs/cli";
 *
 * export default defineConfig({
 *   generators: {
 *     tailwind: {
 *       version: "v4",
 *     },
 *     database: {
 *       orm: "prisma",
 *       provider: "postgresql",
 *       seed: false,
 *     },
 *     auth: {
 *       provider: "better-auth",
 *       orm: "prisma",
 *     },
 *   },
 * });
 * ```
 */
export function defineConfig(config: DxgConfig): DxgConfig {
  return config;
}

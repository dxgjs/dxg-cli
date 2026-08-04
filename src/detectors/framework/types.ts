// Framework-specific detection types

import type { FrameworkInfo } from "../../core/context/types";
import type { Detector } from "../types";

/**
 * A framework detector identifies which framework the project uses.
 *
 * Detection strategies:
 * - Check for framework-specific config files (next.config.*, nuxt.config.*)
 * - Check package.json dependencies
 * - Check for framework-specific directory structures
 */
export interface FrameworkDetector extends Detector<FrameworkInfo> {
  /** Framework identifier */
  readonly frameworkName: string;
}

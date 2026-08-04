// Detector type definitions
// Each detector analyzes the project and populates a portion of the context

import type { ProjectContext } from "../core/context/types";

/**
 * Base interface for all detectors.
 * Detectors are responsible for analyzing the project filesystem
 * and populating the appropriate context fields.
 */
export interface Detector<T> {
  /** Unique detector name for logging and debugging */
  readonly name: string;

  /** Detection priority (higher runs first) */
  readonly priority: number;

  /**
   * Attempt to detect the target in the project.
   * Returns the detection result or null if not found.
   */
  detect(context: ProjectContext): Promise<T | null>;

  /**
   * Apply the detection result to the context.
   * Called only when detect() returns a non-null value.
   */
  apply(context: ProjectContext, result: T): void;
}

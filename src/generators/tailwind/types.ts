// Tailwind generator type definitions

/**
 * Tailwind CSS version
 */
export type TailwindVersion = "v3" | "v4";

/**
 * Configuration options for the Tailwind generator
 */
export interface TailwindGeneratorOptions {
  /** Tailwind CSS version (defaults to v4) */
  version?: TailwindVersion;
}

// Shadcn and npm dependency collectors for component scaffolds.
//
// Extracts and deduplicates dependencies from a list of scaffolds.
// Used by the generator to install all required packages before rendering
// the scaffold templates.

import type { ComponentScaffold } from "./types";
import type { Dependency } from "../../../installers/types";

/**
 * Collect all unique shadcn/ui component names required by the given scaffolds.
 * Returns a deduplicated array ready for installShadcnComponents.
 */
export function collectShadcnRequirements(
  scaffolds: ComponentScaffold[],
): string[] {
  const requirements = new Set<string>();

  for (const scaffold of scaffolds) {
    if (scaffold.shadcnRequirements) {
      for (const component of scaffold.shadcnRequirements) {
        requirements.add(component);
      }
    }
  }

  return Array.from(requirements);
}

/**
 * Collect all unique npm dependencies required by the given scaffolds.
 * Returns a deduplicated array ready for installDependencies.
 * Deduplication is by package name only — version conflicts across scaffolds
 * are not detected here (the installer will skip already-installed packages).
 */
export function collectNpmDependencies(
  scaffolds: ComponentScaffold[],
): Dependency[] {
  const seen = new Map<string, Dependency>();

  for (const scaffold of scaffolds) {
    if (scaffold.dependencies) {
      for (const dep of scaffold.dependencies) {
        // Deduplicate by name; first occurrence wins (registry order).
        if (!seen.has(dep.name)) {
          seen.set(dep.name, dep);
        }
      }
    }
  }

  return Array.from(seen.values());
}

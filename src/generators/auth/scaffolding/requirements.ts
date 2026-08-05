// Shadcn requirements collector for component scaffolds.
//
// Extracts and deduplicates shadcn/ui component dependencies from a list of
// scaffolds. Used by the generator to install all required shadcn components
// before rendering the scaffold templates.

import type { ComponentScaffold } from "./types";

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

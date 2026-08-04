// Prisma schema manager — validates and repairs schema

import type { ProjectContext } from "../../../../core/context/types";
import { recordOperation } from "../../../../core/context/builder";
import { getFs } from "../../../../utils/fs";
import type { StepReporter } from "../../../../core/pipeline/reporter";

export async function validatePrismaSchema(
  context: ProjectContext,
  schemaPath: string,
  reporter: StepReporter,
): Promise<string | null> {
  const fs = await getFs();

  if (!(await fs.pathExists(schemaPath))) {
    // Should have been created by initialize() — if not, it's fine, just skip
    return null;
  }

  const existingContent = await fs.readFile(schemaPath, "utf-8");

  if (existingContent.trim().length === 0) {
    reporter.warn("Schema file is empty. Run prisma init first.");
    return null;
  }

  // Verify it has the minimum required blocks
  const hasGenerator = existingContent.includes("generator client");
  const hasDatasource = existingContent.includes("datasource db");

  if (!hasGenerator || !hasDatasource) {
    reporter.warn(
      "Schema is missing generator or datasource. Run prisma init to regenerate.",
    );
    return null;
  }

  recordOperation(context, {
    type: "skip",
    description: "prisma/schema.prisma already configured",
  });
  return null;
}

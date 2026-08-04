// Prisma package.json scripts

import type { ProjectContext } from "../../../../core/context/types";
import { addPackageScripts } from "../../../../core/package-json/scripts";

const PRISMA_SCRIPTS: Record<string, string> = {
  "db:generate": "prisma generate",
  "db:push": "prisma db push",
  "db:seed": "prisma db seed",
  "db:studio": "prisma studio",
};

export async function addPrismaScripts(context: ProjectContext): Promise<void> {
  await addPackageScripts(context, {
    label: "Prisma",
    scripts: PRISMA_SCRIPTS,
  });
}

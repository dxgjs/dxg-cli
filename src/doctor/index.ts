// Doctor — project health checks

import type { ProjectContext } from "../core/context/types";
import type { DoctorOutput, DoctorCheck, DoctorItem } from "./types";
import { analyzeProject } from "../core/analyzer/project-analyzer";
import { checkFramework } from "./checks/framework";
import { checkTailwind } from "./checks/tailwind";
import { checkShadcn } from "./checks/shadcn";
import { checkPrisma } from "./checks/prisma";
import { checkAuth } from "./checks/auth";
import { checkDependencies } from "./checks/dependencies";

export async function runDoctorChecks(ctx: ProjectContext): Promise<DoctorOutput> {
  // Unified analysis
  const analysis = await analyzeProject(ctx);

  // Individual checks
  const checks: DoctorCheck[] = [
    { label: "Framework", run: checkFramework },
    { label: "Tailwind CSS", run: checkTailwind },
    { label: "shadcn/ui", run: checkShadcn },
    { label: "Prisma", run: checkPrisma },
    { label: "Better Auth", run: checkAuth },
    { label: "Dependencies", run: checkDependencies },
  ];

  const checkResults: { label: string; items: DoctorItem[] }[] = [];

  for (const check of checks) {
    const result = await check.run(ctx);
    checkResults.push({ label: check.label, items: result.items });
  }

  return { analysis, checkResults };
}

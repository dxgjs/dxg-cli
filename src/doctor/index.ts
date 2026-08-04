// Doctor — project health checks

import type { ProjectContext } from "../core/context/types";
import { displayPath, terminal } from "../core/terminal";
import type { DoctorCheck } from "./types";
import { analyzeProject } from "../core/analyzer/project-analyzer";
import { checkFramework } from "./checks/framework";
import { checkTailwind } from "./checks/tailwind";
import { checkShadcn } from "./checks/shadcn";
import { checkPrisma } from "./checks/prisma";
import { checkAuth } from "./checks/auth";
import { checkDependencies } from "./checks/dependencies";

export async function runDoctorChecks(ctx: ProjectContext): Promise<void> {
  terminal.info("Running project health check");

  // Unified analysis
  const analysis = await analyzeProject(ctx);
  printAnalysisSummary(analysis, ctx.rootPath);

  // Individual checks
  const checks: DoctorCheck[] = [
    { label: "Framework", run: checkFramework },
    { label: "Tailwind CSS", run: checkTailwind },
    { label: "shadcn/ui", run: checkShadcn },
    { label: "Prisma", run: checkPrisma },
    { label: "Better Auth", run: checkAuth },
    { label: "Dependencies", run: checkDependencies },
  ];

  terminal.verbose("Detailed checks:");

  let allOk = true;

  for (const check of checks) {
    const result = await check.run(ctx);
    terminal.verbose(`${check.label}:`);

    for (const item of result.items) {
      if (item.status === "ok") terminal.success(item.message);
      else if (item.status === "warning") terminal.warning(item.message);
      else
        terminal.error(item.message, {
          title: `${check.label} check failed`,
          fix: item.action ?? "Review the project configuration",
        });
      if (item.action) {
        terminal.verbose(`Fix: ${item.action}`);
      }
    }

    if (!result.ok) allOk = false;
  }

  if (allOk) {
    terminal.success("All checks passed");
  } else {
    terminal.warning("Some checks need attention; review the messages above");
  }
}

function printAnalysisSummary(
  analysis: Awaited<ReturnType<typeof analyzeProject>>,
  rootPath: string,
): void {
  terminal.verbose("Project overview:");

  // Framework
  const fw = analysis.framework;
  terminal.verbose(
    `Framework: ${fw.detected ? (fw.name ?? "detected") : "not detected"}${fw.version ? ` ${fw.version}` : ""}`,
  );

  // Language
  terminal.verbose(`Language: ${analysis.language.type}`);

  // Package manager
  terminal.verbose(`Package manager: ${analysis.packageManager.name}`);

  // Tailwind
  const tw = analysis.tailwind;
  terminal.verbose(
    `Tailwind: ${tw.configured ? tw.version : "not configured"}`,
  );

  // shadcn/ui
  const ui = analysis.ui;
  terminal.verbose(
    `shadcn/ui: ${ui.initialized ? "initialized" : "not initialized"}`,
  );

  // Database
  const db = analysis.database;
  terminal.verbose(
    `Database: ${db.configured ? `${db.orm} (${db.provider})` : "not configured"}`,
  );

  // Auth
  const auth = analysis.auth;
  terminal.verbose(
    `Auth: ${auth.configured ? (auth.provider ?? "configured") : "not configured"}`,
  );

  // Structure
  const s = analysis.structure;
  terminal.verbose(`Structure: ${s.hasSrcDir ? "src/" : "root"}`);
  terminal.verbose(`Components: ${displayPath(s.componentsDir, rootPath)}`);
  terminal.verbose(`Lib: ${displayPath(s.libDir, rootPath)}`);
}

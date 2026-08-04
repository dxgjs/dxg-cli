// Prisma doctor check

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { detectPrisma } from "../../detectors/features/prisma-detector";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { getFs } from "../../utils/fs";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkPrisma(ctx: ProjectContext): Promise<DoctorResult> {
  const items: DoctorItem[] = [];
  const fs = await getFs();
  const detection = await detectPrisma(ctx);

  const pm = ctx.packageManager.name;
  const pmService = new PackageManagerService();

  if (!detection.isConfigured) {
    if (detection.hasSchema || detection.hasConfig) {
      items.push({
        status: "warning",
        message: "Partially configured",
        action: "Run dxg add database",
      });
    } else {
      items.push({ status: "ok", message: "Not installed" });
    }
    return { ok: true, items };
  }

  const pkgJson = await fs.readJson(path.join(ctx.rootPath, "package.json"));
  const allDeps = { ...pkgJson.dependencies, ...pkgJson.devDependencies };
  const prismaVersion = allDeps["prisma"]?.replace("^", "") ?? "unknown";

  items.push({ status: "ok", message: `Prisma ${prismaVersion} installed` });

  if (detection.currentProvider) {
    items.push({
      status: "ok",
      message: `Provider: ${detection.currentProvider}`,
    });
  }

  if (detection.hasSchema || detection.hasConfig) {
    items.push({ status: "ok", message: "Schema/config exists" });
  } else {
    items.push({
      status: "warning",
      message: "Schema/config missing",
      action: "Run dxg add database",
    });
  }

  if (detection.hasClient) {
    items.push({ status: "ok", message: "Prisma client exists" });
  } else {
    const args = pmService.buildExecuteArgs(["prisma", "generate"], pm);
    const cmd = args.join(" ");
    items.push({
      status: "warning",
      message: "Prisma client not generated",
      action: `Run ${cmd}`,
    });
  }

  if (detection.hasProviderDeps) {
    items.push({ status: "ok", message: "Provider dependencies installed" });
  } else {
    items.push({
      status: "warning",
      message: "Provider dependencies missing",
      action: "Run dxg add database",
    });
  }

  // Check for deprecated prisma.seed in package.json
  if (pkgJson.prisma?.seed) {
    items.push({
      status: "warning",
      message: "Deprecated prisma.seed in package.json (Prisma v6 style)",
      action: "Remove prisma.seed from package.json and use prisma.config.ts",
    });
  }

  return { ok: items.every((i) => i.status === "ok"), items };
}

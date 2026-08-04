// Dependencies doctor check

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { getFs } from "../../utils/fs";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkDependencies(
  ctx: ProjectContext,
): Promise<DoctorResult> {
  const items: DoctorItem[] = [];
  const fs = await getFs();

  const pkgJson = await fs.readJson(path.join(ctx.rootPath, "package.json"));
  const prodDeps = Object.keys(pkgJson.dependencies ?? {}).length;
  const devDeps = Object.keys(pkgJson.devDependencies ?? {}).length;

  // Package manager info — already detected once during the
  // pre-command detection pipeline, no need to re-run detect().
  const pm = ctx.packageManager.name;
  items.push({
    status: "ok",
    message: `Package manager: ${pm}`,
  });

  items.push({
    status: "ok",
    message: `${prodDeps} production, ${devDeps} dev dependencies`,
  });

  return { ok: items.every((i) => i.status === "ok"), items };
}

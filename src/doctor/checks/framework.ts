// Framework doctor check

import type { ProjectContext } from "../../core/context/types";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkFramework(
  ctx: ProjectContext,
): Promise<DoctorResult> {
  const items: DoctorItem[] = [];

  if (ctx.framework) {
    const version = ctx.framework.version ? ` ${ctx.framework.version}` : "";
    items.push({
      status: "ok",
      message: `${ctx.framework.name}${version} (${ctx.framework.srcDir === "src" ? "src directory" : "root directory"})`,
    });

    if (ctx.framework.configFiles.length > 0) {
      items.push({
        status: "ok",
        message: `Config: ${ctx.framework.configFiles.join(", ")}`,
      });
    }
  } else {
    items.push({
      status: "warning",
      message: "No framework detected",
      action: "Run this command from a Next.js project directory",
    });
  }

  return { ok: items.every((i) => i.status === "ok"), items };
}

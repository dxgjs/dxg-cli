// shadcn/ui doctor check

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { detectShadcn } from "../../detectors/features/shadcn-detector";
import { getFs } from "../../utils/fs";
import { resolvePaths } from "../../core/path-resolver";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkShadcn(ctx: ProjectContext): Promise<DoctorResult> {
  const items: DoctorItem[] = [];
  const fs = await getFs();
  const detection = await detectShadcn(ctx);

  if (!detection.initialized) {
    items.push({ status: "ok", message: "Not installed" });
    return { ok: true, items };
  }

  // Check components.json
  const componentsJsonPath = path.join(ctx.rootPath, "components.json");
  if (await fs.pathExists(componentsJsonPath)) {
    try {
      const configContent = await fs.readJson(componentsJsonPath);
      if (configContent.aliases?.components && configContent.tailwind?.config) {
        items.push({ status: "ok", message: "components.json valid" });
      } else {
        items.push({
          status: "warning",
          message: "components.json may be invalid",
        action: "Run dxg add ui",
        });
      }
    } catch {
      items.push({
        status: "warning",
        message: "components.json is corrupted",
        action: "Run dxg add ui",
      });
    }
  } else {
    items.push({
      status: "warning",
      message: "components.json missing",
      action: "Run dxg add ui",
    });
  }

  // Check components directory
  const paths = await resolvePaths(ctx);
  const uiDir = paths.ui;

  if (await fs.pathExists(uiDir)) {
    const files = await fs.readdir(uiDir);
    const components = files.filter(
      (f: string) => f.endsWith(".tsx") || f.endsWith(".jsx"),
    );
    if (components.length > 0) {
      items.push({
        status: "ok",
        message: `${components.length} component(s) installed`,
      });
    } else {
      items.push({
        status: "warning",
        message: "No components installed",
        action: "Run dxg add ui --components button,card",
      });
    }
  } else {
    items.push({
      status: "warning",
      message: "components/ui directory missing",
      action: "Run dxg add ui",
    });
  }

  return { ok: items.every((i) => i.status === "ok"), items };
}

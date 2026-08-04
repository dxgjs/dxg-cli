// Tailwind CSS doctor check

import type { ProjectContext } from "../../core/context/types";
import { detectTailwind } from "../../detectors/features/tailwind-detector";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkTailwind(
  ctx: ProjectContext,
): Promise<DoctorResult> {
  const items: DoctorItem[] = [];
  const detection = await detectTailwind(ctx);

  if (!detection.configured) {
    items.push({ status: "ok", message: "Not installed" });
    return { ok: true, items };
  }

  items.push({
    status: "ok",
    message: `${detection.version?.toUpperCase()} detected`,
  });

  if (detection.configFile) {
    items.push({ status: "ok", message: `Config: ${detection.configFile}` });
  }

  if (detection.hasPostCSS) {
    items.push({ status: "ok", message: "postcss.config OK" });
  } else {
    items.push({
      status: "warning",
      message: "postcss.config missing",
      action: "Run dxg add tailwind",
    });
  }

  if (detection.globalCssFile) {
    items.push({ status: "ok", message: `${detection.globalCssFile} exists` });
  } else {
    items.push({
      status: "warning",
      message: "globals.css missing",
      action: "Run dxg add tailwind",
    });
  }

  if (detection.globalCssImported) {
    items.push({ status: "ok", message: "globals.css imported in entry file" });
  } else {
    items.push({
      status: "warning",
      message: "globals.css not imported",
      action: "Run dxg add tailwind",
    });
  }

  return { ok: items.every((i) => i.status === "ok"), items };
}

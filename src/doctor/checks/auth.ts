// Better Auth doctor check

import type { ProjectContext } from "../../core/context/types";
import { detectBetterAuth } from "../../detectors/features/better-auth-detector";
import type { DoctorResult, DoctorItem } from "../types";

export async function checkAuth(ctx: ProjectContext): Promise<DoctorResult> {
  const items: DoctorItem[] = [];
  const detection = await detectBetterAuth(ctx);

  if (!detection.hasDependencies) {
    items.push({ status: "ok", message: "Not installed" });
    return { ok: true, items };
  }

  items.push({
    status: "ok",
    message: `Better Auth ${detection.installedVersion ?? "unknown"} installed`,
  });

  if (detection.hasAuthConfig) {
    items.push({ status: "ok", message: "lib/auth exists" });
  } else {
    items.push({
      status: "warning",
      message: "lib/auth missing",
      action: "Run dxg add auth",
    });
  }

  if (detection.hasAuthClient) {
    items.push({ status: "ok", message: "lib/auth-client exists" });
  } else {
    items.push({
      status: "warning",
      message: "lib/auth-client missing",
      action: "Run dxg add auth",
    });
  }

  if (detection.hasApiRoute) {
    items.push({ status: "ok", message: "API route handler exists" });
  } else {
    items.push({
      status: "warning",
      message: "API route handler missing",
      action: "Run dxg add auth",
    });
  }

  if (!detection.hasEnvTemplate) {
    items.push({
      status: "warning",
      message: ".env.example missing",
      action: "Run dxg add auth",
    });
  } else if (!detection.envTemplateComplete) {
    items.push({
      status: "warning",
      message: ".env.example incomplete",
      action: "Run dxg add auth",
    });
  } else {
    items.push({ status: "ok", message: ".env.example complete" });
  }

  return { ok: items.every((i) => i.status === "ok"), items };
}

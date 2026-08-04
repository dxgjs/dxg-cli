import type { ProjectContext } from "../../core/context/types";
import type { StepReporter } from "../../core/pipeline/reporter";

export function parseNextMajorVersion(
  context: Pick<ProjectContext, "framework">,
): number | null {
  const version = context.framework?.version;
  if (!version) return null;
  const match = /^(\d+)/.exec(version);
  return match ? parseInt(match[1], 10) : null;
}

export function resolveProxyFileName(
  context: Pick<ProjectContext, "framework" | "language">,
  reporter?: Pick<StepReporter, "warn">,
): string {
  const ext = context.language === "typescript" ? "ts" : "js";
  const major = parseNextMajorVersion(context);
  if (major === null) {
    reporter?.warn(
      `Could not detect Next.js version. Defaulting to proxy.${ext} (Next.js 16+ convention).`,
    );
    return `proxy.${ext}`;
  }
  return major >= 16 ? `proxy.${ext}` : `middleware.${ext}`;
}

export function resolveProxyFunctionName(
  context: Pick<ProjectContext, "framework">,
): "proxy" | "middleware" {
  const major = parseNextMajorVersion(context);
  return major === null || major >= 16 ? "proxy" : "middleware";
}

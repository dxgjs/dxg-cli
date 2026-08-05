// Task: Better Auth API route handler (app/api/auth/[...all]/route.ts).
//
// A cheap detection flag (hasApiRoute) fully decides "already there", so this
// task uses a real guard: satisfied → runTasks records the skip centrally;
// otherwise apply creates the route.

import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import type { GeneratorTask } from "../../../core/task/types";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import { renderAuthTemplate, type AuthPaths } from "./render";

export function apiRouteTask(
  paths: AuthPaths,
): GeneratorTask<BetterAuthDetectionResult> {
  return {
    name: "api-route",
    guard: (detection) =>
      detection.hasApiRoute
        ? { satisfied: "API route handler already exists" }
        : "run",
    async apply(detection, { ctx, reporter }) {
      reporter.note("Creating API route handler...");
      const rendered = await renderAuthTemplate(
        ctx,
        paths,
        "auth/route.ts.tpl",
      );
      await writeTrackedFile(ctx, detection.routePath, rendered);
      return { status: "applied", messages: ["Created API route handler"] };
    },
  };
}

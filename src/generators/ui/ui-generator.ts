// shadcn/ui generator — orchestrator
// Owns detection, the branch-specific notes, and dispatch of the single
// `init-shadcn` task through `runTasks`. The init/regenerate/self-heal-skip
// logic lives in that task (see ./tasks), so shadcn/ui follows the same
// GeneratorTask ecosystem as auth, database, and tailwind.

import type { ProjectContext } from "../../core/context/types";
import { detectShadcn } from "../../detectors/features/shadcn-detector";
import type { StepReporter } from "../../core/pipeline/reporter";
import { runTasks } from "../../core/task/run-tasks";
import { initShadcnTask } from "./tasks";

export class UiGenerator {
  async generate(
    context: ProjectContext,
    reporter: StepReporter,
  ): Promise<void> {
    reporter.note("Checking existing shadcn/ui installation...");

    const detection = await detectShadcn(context);

    if (detection.initialized) {
      reporter.note("shadcn/ui detected.");

      // Unlike a plain repair, `dxg add ui --force` regenerates instead of
      // being a silent no-op on a project that already has shadcn/ui (see the
      // CLI UX audit, C2). The task's guard makes the !force case a self-heal
      // skip; only announce the regenerate when we will actually do it.
      if (context.force) {
        reporter.note("Regenerating shadcn/ui configuration...");
      }
    } else {
      reporter.note("No shadcn/ui installation detected.");
      reporter.note("Initializing shadcn/ui...");
    }

    await runTasks([initShadcnTask], detection, { ctx: context, reporter });
  }
}

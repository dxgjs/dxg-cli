// Handler for Better Auth API route (auth/api/[...all]/route.ts)
import path from "node:path";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import { recordOperation } from "../../../core/context/builder";
import {
  TemplateEngine,
  type TemplateVariables,
} from "../../../core/templates/template-engine";
import type { ProjectContext } from "../../../core/context/types";
import type { StepReporter } from "../../../core/pipeline/reporter";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";

export interface ApiRouteDeps {
  context: ProjectContext;
  reporter: StepReporter;
  detection: BetterAuthDetectionResult;
}

export class ApiRouteHandler {
  constructor(private deps: ApiRouteDeps) {}

  private get ctx(): ProjectContext {
    return this.deps.context;
  }
  private get reporter(): StepReporter {
    return this.deps.reporter;
  }
  private get detection(): BetterAuthDetectionResult {
    return this.deps.detection;
  }

  async execute(): Promise<string | null> {
    return this.handleApiRoute();
  }

  private async handleApiRoute(): Promise<string | null> {
    if (this.detection.hasApiRoute) {
      recordOperation(this.ctx, {
        type: "skip",
        description: "API route handler already exists",
      });
      return null;
    }

    this.reporter.note("Creating API route handler...");
    const renderedRoute = await this.loadAndRenderTemplate("auth/route.ts.tpl");

    await writeTrackedFile(this.ctx, this.detection.routePath, renderedRoute);
    return "Created API route handler";
  }

  private async loadAndRenderTemplate(
    templatePath: string,
    extraVars: Record<string, string> = {},
  ): Promise<string> {
    const engine = new TemplateEngine();
    const content = await engine.loadTemplate(templatePath);
    return engine.render(content, this.buildVariables(extraVars));
  }

  private buildVariables(extraVars: Record<string, string>): TemplateVariables {
    return {
      projectName: path.basename(this.ctx.rootPath),
      framework: this.ctx.framework?.name ?? "next",
      language: this.ctx.language,
      useSrcDir: false,
      libAlias: "@/lib",
      componentsAlias: "@/components",
      ...extraVars,
    };
  }
}

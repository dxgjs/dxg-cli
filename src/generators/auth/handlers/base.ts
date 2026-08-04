// Base handler class for Better Auth generation steps.
import path from "node:path";
import type { ProjectContext } from "../../../core/context/types";
import type { StepReporter } from "../../../core/pipeline/reporter";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";
import type { TemplateVariables } from "../../../core/templates/template-engine";
import { TemplateEngine } from "../../../core/templates/template-engine";
import type { resolvePaths } from "../../../core/path-resolver";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";

export interface HandlerContext {
  context: ProjectContext;
  reporter: StepReporter;
  paths: Awaited<ReturnType<typeof resolvePaths>>;
  detection: BetterAuthDetectionResult;
}

export abstract class AuthHandler {
  constructor(protected deps: HandlerContext) {}

  abstract execute(): Promise<string | null>;

  protected get ctx(): ProjectContext {
    return this.deps.context;
  }
  protected get reporter(): StepReporter {
    return this.deps.reporter;
  }
  protected get paths() {
    return this.deps.paths;
  }
  protected get detection() {
    return this.deps.detection;
  }

  protected async loadAndRenderTemplate(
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
      useSrcDir: this.paths.rootDir !== this.ctx.rootPath,
      libAlias: this.paths.libAlias,
      componentsAlias: this.paths.componentsAlias,
      ...extraVars,
    };
  }

  protected async createFile(filePath: string, content: string): Promise<void> {
    await writeTrackedFile(this.ctx, filePath, content);
  }
}

// Handler for sign-in/sign-up form components (shadcn/ui based)
import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import {
  TemplateEngine,
  type TemplateVariables,
} from "../../../core/templates/template-engine";
import type { ProjectContext } from "../../../core/context/types";
import type { StepReporter } from "../../../core/pipeline/reporter";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";

export interface FormDeps {
  context: ProjectContext;
  reporter: StepReporter;
  detection: BetterAuthDetectionResult;
  formName: "sign-in-form" | "sign-up-form";
  libAlias?: string;
  useSrcDir?: boolean;
}

export class FormComponentHandler {
  constructor(private deps: FormDeps) {}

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
    const formName = this.deps.formName;
    const formPath =
      formName === "sign-in-form"
        ? this.detection.signInFormPath
        : this.detection.signUpFormPath;

    if (await getFs().then((fs) => fs.pathExists(formPath))) {
      recordOperation(this.ctx, {
        type: "skip",
        description: `${formName} already exists`,
        filePath: path.relative(this.ctx.rootPath, formPath),
      });
      return null;
    }

    this.reporter.note(`Creating ${formName}...`);
    const tplPath = this.getFormTemplatePath(formName);
    const rendered = await this.loadAndRenderTemplate(tplPath, {});

    await writeTrackedFile(this.ctx, formPath, rendered);
    return `Created ${formName}`;
  }

  /**
   * Resolves the form template path based on project language.
   * JavaScript projects get a hand-authored .jsx.tpl sibling instead of
   * a TypeScript-stripped .tsx.tpl: SWC (see loadAndRenderTemplate) always
   * compiles JSX syntax down to createElement()/jsx() calls when asked to
   * strip types from a .tsx source, which is correct for a build step but
   * wrong for source code a developer is meant to read and edit.
   */
  private getFormTemplatePath(
    formName: "sign-in-form" | "sign-up-form",
  ): string {
    const ext = this.ctx.language === "typescript" ? "tsx" : "jsx";
    return `auth/${formName}.${ext}.tpl`;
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
      useSrcDir: this.deps.useSrcDir ?? false,
      libAlias: this.deps.libAlias ?? "@/lib",
      componentsAlias: "@/components",
      ...extraVars,
    };
  }
}

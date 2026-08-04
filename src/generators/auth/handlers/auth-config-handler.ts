// Handler for auth configuration file (auth.ts)
import path from "node:path";
import { getFs } from "../../../utils/fs";
import { recordOperation } from "../../../core/context/builder";
import { mergeTS, promptMerge, type MergeDiff } from "../../../core/merge";
import { writeTrackedFile } from "../../../core/fs/write-tracked-file";
import {
  TemplateEngine,
  type TemplateVariables,
} from "../../../core/templates/template-engine";
import type { ProjectContext } from "../../../core/context/types";
import type { StepReporter } from "../../../core/pipeline/reporter";
import type { BetterAuthDetectionResult } from "../../../detectors/features/better-auth-detector";

export interface AuthConfigDeps {
  context: ProjectContext;
  reporter: StepReporter;
  detection: BetterAuthDetectionResult;
  libAlias?: string;
  useSrcDir?: boolean;
}

export class AuthConfigHandler {
  constructor(private deps: AuthConfigDeps) {}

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
    return this.handleAuthConfig();
  }

  private async handleAuthConfig(): Promise<string | null> {
    const fs = await getFs();
    const renderedConfig = await this.loadAndRenderTemplate(
      this.getAuthTemplatePath(),
      this.getAuthTemplateVars(),
    );

    if (!this.detection.hasAuthConfig) {
      this.reporter.note("Creating missing auth configuration...");
      await this.writeFile(this.detection.authConfigPath, renderedConfig);
      return "Created lib/auth";
    }

    const existingContent = await fs.readFile(
      this.detection.authConfigPath,
      "utf-8",
    );

    if (existingContent.trim().length === 0) {
      this.reporter.note("Replacing empty auth configuration...");
      await this.writeFile(this.detection.authConfigPath, renderedConfig);
      return "Replaced empty lib/auth";
    }

    const mergeResult = mergeTS(renderedConfig, existingContent, "existing");
    const hasChanges = mergeResult.items.some(
      (i) =>
        i.action === "inject" ||
        i.action === "merged" ||
        i.action === "conflict",
    );

    if (!hasChanges) {
      recordOperation(this.ctx, {
        type: "skip",
        description: "lib/auth already configured",
      });
      return null;
    }

    const relPath = path.relative(
      this.ctx.rootPath,
      this.detection.authConfigPath,
    );

    const diff: MergeDiff = {
      missing: mergeResult.items
        .filter((i) => i.action === "inject")
        .map((i) => i.key),
      enriched: mergeResult.items
        .filter((i) => i.action === "merged")
        .map((i) => i.key),
      conflicts: mergeResult.items
        .filter((i) => i.action === "conflict")
        .map((i) => i.key),
      identical: mergeResult.items
        .filter((i) => i.action === "skip")
        .map((i) => i.key),
    };

    const action = await promptMerge(
      relPath,
      diff,
      this.ctx,
      renderedConfig,
      existingContent,
      { allowReplace: true, allowDiff: true },
    );

    if (action === "merge") {
      await fs.writeFile(this.detection.authConfigPath, mergeResult.output);
      recordOperation(this.ctx, {
        type: "modify",
        description: `Merged ${relPath}`,
        filePath: relPath,
      });
      return `Merged ${relPath}`;
    }

    if (action === "replace") {
      await this.writeFile(this.detection.authConfigPath, renderedConfig);
      return `Replaced ${relPath}`;
    }

    recordOperation(this.ctx, {
      type: "skip",
      description: `${relPath} skipped (user chose to keep existing)`,
      filePath: relPath,
    });
    return null;
  }

  private getAuthTemplatePath(): string {
    const config = this.ctx.config.generators?.auth;
    const dbConfig = this.ctx.config.generators?.database;
    const orm = config?.orm ?? dbConfig?.orm ?? "prisma";
    return orm === "drizzle"
      ? "auth/auth-drizzle.ts.tpl"
      : "auth/auth-prisma.ts.tpl";
  }

  private getAuthTemplateVars(): Record<string, string> {
    const dbConfig = this.ctx.config.generators?.database;
    const provider = dbConfig?.provider ?? "postgresql";
    return { databaseProvider: provider };
  }

  private async writeFile(filePath: string, content: string): Promise<void> {
    await writeTrackedFile(this.ctx, filePath, content);
  }

  private async loadAndRenderTemplate(
    templatePath: string,
    extraVars: Record<string, string> = {},
  ): Promise<string> {
    const engine = new TemplateEngine();
    const content = await engine.loadTemplate(templatePath);
    return engine.render(content, this.buildTemplateVariables(extraVars));
  }

  private buildTemplateVariables(
    extraVars: Record<string, string>,
  ): TemplateVariables {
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

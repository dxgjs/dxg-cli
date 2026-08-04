// Prisma ORM adapter

import path from "node:path";
import type { ProjectContext } from "../../../../core/context/types";
import type { ORMAdapter } from "../types";
import type { DatabaseDetectionResult, DatabaseProvider } from "../../types";
import type { StepReporter } from "../../../../core/pipeline/reporter";
import { detectPrisma } from "../../../../detectors/features/prisma-detector";
import { installPrismaDependencies } from "./installer";
import { initializePrisma } from "./initializer";
import { validatePrismaSchema } from "./schema-manager";
import { generatePrismaClient } from "./generate-prisma-client";
import {
  getPrismaProvider,
  getPrismaProviderDependencies,
} from "./providers/catalog";
import { addPrismaScripts } from "./scripts";
import { recordOperation } from "../../../../core/context/builder";
import { getFs } from "../../../../utils/fs";
import { TemplateEngine } from "../../../../core/templates/template-engine";
import { resolvePaths } from "../../../../core/path-resolver";

export const prismaAdapter: ORMAdapter = {
  name: "prisma",
  usesDriverAdapter: true,

  getDependencies(provider: DatabaseProvider) {
    const { dependencies, devDependencies } =
      getPrismaProviderDependencies(provider);
    return [
      ...dependencies.map((d) => ({
        name: d.name,
        version: d.version,
        dev: false,
      })),
      ...devDependencies.map((d) => ({
        name: d.name,
        version: d.version,
        dev: true,
      })),
    ];
  },

  async detect(context: ProjectContext): Promise<DatabaseDetectionResult> {
    return detectPrisma(context);
  },

  async install(
    context: ProjectContext,
    provider: DatabaseProvider,
    reporter: StepReporter,
  ): Promise<void> {
    await installPrismaDependencies(context, provider, reporter);
  },

  async initialize(
    context: ProjectContext,
    provider: DatabaseProvider,
    reporter: StepReporter,
  ): Promise<void> {
    await initializePrisma(context, provider, reporter);
  },

  async validateSchema(
    context: ProjectContext,
    _provider: DatabaseProvider,
    schemaPath: string,
    reporter: StepReporter,
  ): Promise<string | null> {
    return validatePrismaSchema(context, schemaPath, reporter);
  },

  async generateClient(
    context: ProjectContext,
    provider: DatabaseProvider,
    _reporter: StepReporter,
  ): Promise<void> {
    const ext = context.language === "typescript" ? "ts" : "js";
    const paths = await resolvePaths(context);
    const clientPath = path.join(paths.lib, `prisma.${ext}`);

    const fs = await getFs();

    if (!context.force && (await fs.pathExists(clientPath))) {
      const content = await fs.readFile(clientPath, "utf-8");
      if (content.trim().length > 0 && content.includes("PrismaClient")) {
        recordOperation(context, {
          type: "skip",
          description: "Prisma client already configured",
        });
        return;
      }
    }

    const clientContent = await generatePrismaClient(context, provider);

    if (context.mode === "dry-run") {
      const relPath = path.relative(context.rootPath, clientPath);
      recordOperation(context, {
        type: "create",
        description: `Would create ${relPath}`,
        filePath: relPath,
      });
      return;
    }

    await fs.ensureDir(path.dirname(clientPath));
    await fs.writeFile(clientPath, clientContent, "utf-8");

    const relPath = path.relative(context.rootPath, clientPath);
    recordOperation(context, {
      type: "create",
      description: `Created ${relPath}`,
      filePath: relPath,
    });
  },

  async getSeedTemplate(context: ProjectContext): Promise<string> {
    const paths = await resolvePaths(context);

    const engine = new TemplateEngine();
    const content = await engine.loadTemplate(
      "database/orm/prisma/seed.ts.tpl",
    );
    return engine.render(content, {
      projectName: path.basename(context.rootPath),
      framework: context.framework?.name ?? "next",
      language: context.language,
      useSrcDir: paths.rootDir !== context.rootPath,
      libAlias: paths.libAlias,
      componentsAlias: paths.componentsAlias,
    });
  },

  async addScripts(context: ProjectContext): Promise<void> {
    await addPrismaScripts(context);
  },

  caveat(provider: DatabaseProvider): string | null {
    return getPrismaProvider(provider).caveat();
  },
};

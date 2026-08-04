// Prisma Client generator
// No provider-specific logic — delegates to the appropriate provider

import path from "node:path";
import type { ProjectContext } from "../../../../core/context/types";
import type { DatabaseProvider } from "../../types";
import type { GenerateContext } from "./interfaces";
import { TemplateEngine } from "../../../../core/templates/template-engine";
import { resolvePaths } from "../../../../core/path-resolver";
import { getPrismaProvider } from "./providers/catalog";

export async function generatePrismaClient(
  context: ProjectContext,
  provider: DatabaseProvider,
  generateContext: GenerateContext = {},
): Promise<string> {
  const p = getPrismaProvider(provider);
  const paths = await resolvePaths(context);
  const mergedContext: GenerateContext = {
    ...generateContext,
    libAlias: generateContext.libAlias ?? paths.libAlias,
  };

  // Determine template name (allows providers to have conditional logic, e.g. sqlite vs sqlite-bun)
  const templateName = p.getTemplateName
    ? p.getTemplateName(mergedContext)
    : p.templateName;

  // Load and render the template
  const engine = new TemplateEngine();
  const content = await engine.loadTemplate(
    `database/orm/prisma/providers/${templateName}`,
  );
  const rendered = engine.render(content, {
    projectName: path.basename(context.rootPath),
    framework: context.framework?.name ?? "next",
    language: context.language,
    useSrcDir: paths.rootDir !== context.rootPath,
    libAlias: paths.libAlias,
    componentsAlias: paths.componentsAlias,
  });

  return rendered;
}

import path from "node:path";
import type { ProjectContext } from "../../../../core/context/types";
import { recordOperation } from "../../../../core/context/builder";
import { getFs } from "../../../../utils/fs";

export async function injectSeedConfig(context: ProjectContext): Promise<void> {
  const fs = await getFs();
  const configPath = path.join(context.rootPath, "prisma.config.ts");

  if (!(await fs.pathExists(configPath))) return;

  const existingContent = await fs.readFile(configPath, "utf-8");

  if (existingContent.includes("seed:")) return;

  if (context.mode === "dry-run") {
    recordOperation(context, {
      type: "modify",
      description: "Would add seed to prisma.config.ts",
      filePath: "prisma.config.ts",
    });
    return;
  }

  const { Project, SyntaxKind, Node } = await import("ts-morph");
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile(
    "prisma.config.ts",
    existingContent,
    {
      overwrite: true,
    },
  );

  // Find defineConfig call
  const callExpressions = sourceFile.getDescendantsOfKind(
    SyntaxKind.CallExpression,
  );
  const defineConfigCall = callExpressions.find(
    (c) => c.getExpression().getText() === "defineConfig",
  );

  if (!defineConfigCall) return;

  const [configArg] = defineConfigCall.getArguments();
  if (!configArg || !Node.isObjectLiteralExpression(configArg)) return;

  // Find migrations property
  const migrationsProp = configArg.getProperty("migrations");
  if (!migrationsProp || !Node.isPropertyAssignment(migrationsProp)) return;

  const migrationsObj = migrationsProp.getInitializer();
  if (!Node.isObjectLiteralExpression(migrationsObj)) return;

  // Add seed inside migrations
  const seedExt = context.language === "typescript" ? "ts" : "js";
  migrationsObj.addPropertyAssignment({
    name: "seed",
    initializer: `"tsx prisma/seed.${seedExt}"`,
  });

  // Format
  sourceFile.formatText({
    indentSize: 2,
    insertSpaceAfterOpeningAndBeforeClosingNonemptyBraces: true,
  });

  const newContent = sourceFile.getFullText();
  await fs.writeFile(configPath, newContent, "utf-8");

  recordOperation(context, {
    type: "modify",
    description: "Added seed to prisma.config.ts",
    filePath: "prisma.config.ts",
  });
}

/* eslint-disable @typescript-eslint/no-explicit-any */

// Prisma detector
// Detects both Prisma v6 (schema.prisma) and v7 (prisma.config.*)

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import type {
  DatabaseDetectionResult,
  DatabaseProvider,
} from "../../generators/database/types";
import { parsePrismaBlocks } from "../../core/merge/prisma/parser";
import { getPrismaProviderDependencies } from "../../generators/database/orm/prisma/providers/catalog";
import { getFs } from "../../utils/fs";
import { resolvePaths } from "../../core/path-resolver";

const PRISMA_CONFIG_FILES = [
  "prisma.config.ts",
  "prisma.config.js",
  "prisma.config.mts",
  "prisma.config.mjs",
  "prisma.config.cts",
  "prisma.config.cjs",
  ".config/prisma.ts",
  ".config/prisma.js",
  ".config/prisma.mts",
  ".config/prisma.mjs",
  ".config/prisma.cts",
  ".config/prisma.cjs",
];

export async function detectPrisma(
  context: ProjectContext,
): Promise<DatabaseDetectionResult> {
  const fs = await getFs();
  const paths = await resolvePaths(context);
  const ext = context.language === "typescript" ? "ts" : "js";

  const packageJsonPath = path.join(context.rootPath, "package.json");
  const packageJson = await fs.readJson(packageJsonPath);
  const installedDeps = {
    ...packageJson.dependencies,
    ...packageJson.devDependencies,
  };

  const schemaPath = path.join(context.rootPath, "prisma", "schema.prisma");
  const hasSchema = await fs.pathExists(schemaPath);

  const configFile = await findConfigFile(context.rootPath, fs);
  const hasConfig = configFile !== null;

  const clientPath = path.join(paths.lib, `prisma.${ext}`);
  const hasClient = await fs.pathExists(clientPath);

  const seedPath = path.join(context.rootPath, "prisma", `seed.${ext}`);
  const hasSeed = await fs.pathExists(seedPath);

  const hasSeedScript = Boolean(packageJson.prisma?.seed);
  const hasTsx = "tsx" in installedDeps;

  let schemaContent: string | undefined;
  let currentProvider: DatabaseProvider | undefined;

  if (hasSchema) {
    schemaContent = await fs.readFile(schemaPath, "utf-8");
    currentProvider = extractProvider(schemaContent);
  }

  let hasProviderDeps = false;
  if (currentProvider) {
    const { dependencies, devDependencies } =
      getPrismaProviderDependencies(currentProvider);
    const allProviderDeps = [...dependencies, ...devDependencies];
    hasProviderDeps = allProviderDeps.every((d) => d.name in installedDeps);
  }

  const configured = (hasSchema || hasConfig) && hasClient && hasProviderDeps;

  return {
    hasSchema,
    hasConfig,
    hasClient,
    hasSeed,
    hasSeedScript,
    hasProviderDeps,
    hasTsx,
    configured,
    schemaPath,
    clientPath,
    seedPath,
    schemaContent,
    currentProvider,
  };
}

async function findConfigFile(
  rootPath: string,
  fs: any,
): Promise<string | null> {
  for (const file of PRISMA_CONFIG_FILES) {
    if (await fs.pathExists(path.join(rootPath, file))) {
      return file;
    }
  }
  return null;
}

/** Max schema size we attempt to parse (10 MB). Prevents pathological
 * inputs from freezing the CLI while still covering any real project. */
const MAX_SCHEMA_SIZE = 10 * 1024 * 1024;

function extractProvider(schema: string): DatabaseProvider | undefined {
  if (schema.length > MAX_SCHEMA_SIZE) return undefined;

  const blocks = parsePrismaBlocks(schema);
  const datasource = blocks.find(
    (b) => b.kind === "datasource" && b.name === "db",
  );

  if (!datasource) return undefined;

  const providerField = datasource.fields?.find((f) => f.name === "provider");

  if (!providerField) return undefined;

  const provider = extractQuotedValue(providerField.raw);
  if (!provider) return undefined;

  const validProviders: DatabaseProvider[] = [
    "postgresql",
    "mysql",
    "sqlite",
    "sqlserver",
    "mongodb",
    "cockroachdb",
    "planetscale",
  ];

  return validProviders.includes(provider as DatabaseProvider)
    ? (provider as DatabaseProvider)
    : undefined;
}

function extractQuotedValue(text: string): string | null {
  let quote: string | null = null;
  let startIndex = -1;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (quote) {
      if (char === "\\") {
        i++;
        continue;
      }

      if (char === quote) {
        return text.slice(startIndex, i);
      }

      continue;
    }

    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      startIndex = i + 1;
    }
  }

  return null;
}

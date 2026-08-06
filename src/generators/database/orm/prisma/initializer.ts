/* eslint-disable @typescript-eslint/no-explicit-any */

// Prisma initializer
// Decisions:
// - Keep prisma init (don't replace with template)
// - Clear blocking prisma/ folder BEFORE calling prisma init
// - No try/catch that swallows errors
// - Post-condition: verify schema.prisma exists after init
// - Interactive prompt when prisma/ contains files (without --force)
// - Backup with timestamp on --force
// - Record operation in context for proper operation summary
// - Detects all Prisma config formats (prisma.config.* and .config/prisma.*)

import path from "node:path";
import { confirm, isCancel } from "@clack/prompts";
import type { ProjectContext } from "../../../../core/context/types";
import { recordOperation } from "../../../../core/context/builder";
import type { DatabaseProvider } from "../../types";
import { PackageManagerService } from "../../../../services/package-manager/package-manager-service";
import { CliError, UserCancelledError } from "../../../../core/errors";
import { getFs } from "../../../../utils/fs";
import { resolvePaths, stripAtPrefix } from "../../../../core/path-resolver";
import type { StepReporter } from "../../../../core/pipeline/reporter";
import { terminal } from "../../../../core/terminal";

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

export async function initializePrisma(
  context: ProjectContext,
  provider: DatabaseProvider,
  reporter: StepReporter,
): Promise<void> {
  const fs = await getFs();
  const paths = await resolvePaths(context);
  const prismaDir = path.join(context.rootPath, "prisma");
  const schemaPath = path.join(prismaDir, "schema.prisma");
  const outputPath = path.posix.join(
    "..",
    stripAtPrefix(paths.libAlias),
    "generated",
    "prisma",
  );

  // Check if already initialized via any config format. Captured before
  // any write happens so the operation recorded at the end of this
  // function can accurately say "create" (nothing was here) vs
  // "regenerate" (something was here and got backed up + replaced).
  const hasSchema = await fs.pathExists(schemaPath);
  const hasConfig = await findConfigFile(context.rootPath, fs);
  const wasAlreadyInitialized = hasSchema || hasConfig;

  if (hasSchema || hasConfig) {
    if (!context.force && !context.yes) {
      const foundVia = hasSchema
        ? "prisma/schema.prisma"
        : "an existing Prisma config file";
      reporter.note(`Found ${foundVia} — skipping \`prisma init\`.`);
      return;
    }
    // --force: backup existing and reinitialize
    await clearBlockingPrismaDir(context, reporter, fs, prismaDir);
  } else {
    // Clear blocking prisma/ folder if it exists
    await clearBlockingPrismaDir(context, reporter, fs, prismaDir);
  }

  // PlanetScale is MySQL-compatible — prisma init only accepts the
  // underlying datasource provider name, not the vendor name.
  const datasourceProvider = provider === "planetscale" ? "mysql" : provider;

  if (context.mode === "dry-run") {
    reporter.note(
      `Would run: prisma init --datasource-provider ${datasourceProvider} --output ${outputPath}`,
    );
    return;
  }

  reporter.note(`Initializing Prisma with ${provider}...`);

  const pm = new PackageManagerService();
  await pm.execute(
    [
      "prisma",
      "init",
      "--datasource-provider",
      datasourceProvider,
      "--output",
      outputPath,
    ],
    {
      cwd: context.rootPath,
      preferBun: true,
      packageManager: context.packageManager.name,
    },
  );

  // Post-condition: schema.prisma must exist
  if (!(await fs.pathExists(schemaPath))) {
    throw new Error(
      "prisma init completed but no schema.prisma was created. " +
        "This may indicate a Prisma version mismatch or a corrupted installation.",
    );
  }

  recordOperation(
    context,
    wasAlreadyInitialized
      ? {
          type: "regenerate",
          description:
            "Regenerated Prisma (schema.prisma + prisma.config.ts) — previous prisma/ backed up",
          filePath: "prisma/schema.prisma",
        }
      : {
          type: "create",
          description: "Initialized Prisma (schema.prisma + prisma.config.ts)",
          filePath: "prisma/schema.prisma",
        },
  );
}

async function findConfigFile(rootPath: string, fs: any): Promise<boolean> {
  for (const file of PRISMA_CONFIG_FILES) {
    if (await fs.pathExists(path.join(rootPath, file))) {
      return true;
    }
  }
  return false;
}

async function clearBlockingPrismaDir(
  context: ProjectContext,
  reporter: StepReporter,
  fs: Awaited<ReturnType<typeof getFs>>,
  prismaDir: string,
): Promise<void> {
  if (!(await fs.pathExists(prismaDir))) return;

  const entries = await fs.readdir(prismaDir);

  if (entries.length === 0) {
    await fs.remove(prismaDir);
    return;
  }

  const isInoffensive = entries.every(
    (e: string) => e === "migrations" || e === ".gitkeep",
  );

  if (isInoffensive) {
    await fs.remove(prismaDir);
    return;
  }

  if (!context.force && !context.yes) {
    if (context.noInteractive) {
      throw new CliError(
        "Cannot initialize Prisma: prisma/ directory already exists and contains files.\n" +
          "  Run with --force to back it up automatically and reinitialize.",
        { code: "PRISMA_INIT_BLOCKED" },
      );
    }

    // Always visible, not gated by --verbose: an interactive question
    // follows immediately, so the context for it must be visible too —
    // same convention as core/merge/prompt.ts.
    terminal.warning(
      "The prisma/ directory already exists and contains files.",
    );

    const result = await confirm({
      message: "Backup the existing directory and reinitialize?",
      initialValue: false,
    });

    if (isCancel(result)) {
      throw new UserCancelledError();
    }

    if (result !== true) {
      throw new CliError(
        "Cannot initialize Prisma: prisma/ directory already exists.\n" +
          "  Run with --force to backup automatically and reinitialize.",
        { code: "PRISMA_INIT_BLOCKED" },
      );
    }
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = path.join(
    path.dirname(prismaDir),
    `prisma.backup-${timestamp}`,
  );

  await fs.move(prismaDir, backupPath, { overwrite: false });
  reporter.warn(`Existing prisma/ backed up to ${path.basename(backupPath)}`);
}

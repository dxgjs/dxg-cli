// Database generator — Orchestrator
// Supports Prisma (default) and Drizzle (future)

import path from "node:path";
import type { ProjectContext } from "../../core/context/types";
import { recordOperation, withSkipScope } from "../../core/context/builder";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";
import { installDependencies } from "../../installers/dependency-installer";
import type {
  DatabaseGeneratorOptions,
  DatabaseProvider,
  ORMProvider,
} from "./types";
import type { ORMAdapter } from "./orm/types";
import { prismaAdapter } from "./orm/prisma";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import { injectSeedConfig } from "./orm/prisma/seed-config";
import type { StepReporter } from "../../core/pipeline/reporter";
import { CliError } from "../../core/errors";
import { terminal } from "../../core/terminal";

export class DatabaseGenerator {
  private getAdapter(orm: ORMProvider): ORMAdapter {
    switch (orm) {
      case "prisma":
        return prismaAdapter;
      case "drizzle":
        // The Drizzle adapter (./orm/drizzle) is still a work-in-progress
        // scaffold — every one of its methods throws. Fail here, before
        // reporter.note()/adapter.detect() even run, so the user gets one
        // clear message instead of a generic error surfacing mid-pipeline.
        throw new CliError(
          "Drizzle support isn't ready yet — every operation currently fails.\n" +
            "  Use --orm prisma (the default) for now.",
          { code: "ORM_UNSUPPORTED" },
        );
      default:
        throw new CliError(`Unsupported ORM: ${orm}`, {
          code: "ORM_UNSUPPORTED",
        });
    }
  }

  async generate(
    context: ProjectContext,
    reporter: StepReporter,
    options: DatabaseGeneratorOptions = {},
  ): Promise<void> {
    const config = context.config.generators?.database;
    const orm = options.orm ?? config?.orm ?? "prisma";
    const provider = options.provider ?? config?.provider ?? "postgresql";
    const seed = options.seed ?? config?.seed ?? false;

    const adapter = this.getAdapter(orm);

    reporter.note(`Checking existing ${adapter.name} installation...`);

    const detection = await adapter.detect(context);

    if (detection.isConfigured) {
      // Provider mismatch detection
      if (detection.currentProvider && detection.currentProvider !== provider) {
        if (context.force) {
          reporter.note(
            `${adapter.name} (${detection.currentProvider} → ${provider}).`,
          );
        } else {
          reporter.note(
            `${adapter.name} (${detection.currentProvider} → ${provider} mismatch).`,
          );
          reporter.warn(
            "No changes applied (safe mode). Run with --force to update schema.",
          );
          return;
        }
      } else {
        reporter.note(`${adapter.name} detected.`);
      }

      // --force mode: regenerate everything
      if (context.force) {
        reporter.note("Regenerating configuration...");
        await this.forceRegenerate(context, reporter, adapter, provider, seed);
        return;
      }

      reporter.note("Verifying configuration...");

      await this.repair(context, reporter, adapter, detection, provider, seed);

      return;
    }

    reporter.note(`No ${adapter.name} installation detected.`);
    reporter.note(`Installing ${adapter.name}...`);

    await this.freshInstall(context, reporter, adapter, provider, seed);
  }

  private async forceRegenerate(
    context: ProjectContext,
    reporter: StepReporter,
    adapter: ORMAdapter,
    provider: DatabaseProvider,
    seed: boolean,
  ): Promise<void> {
    await adapter.install(context, provider, reporter);

    reporter.note("Regenerating Prisma schema...");
    await adapter.initialize(context, provider, reporter);

    if (seed) {
      await injectSeedConfig(context);

      // Ensure tsx is installed
      const detection = await adapter.detect(context);
      if (!detection.hasTsx) {
        await installDependencies(
          [{ name: "tsx", version: "latest", dev: true }],
          context,
          reporter,
        );
      }
    }

    reporter.note("Regenerating Prisma client...");
    await adapter.generateClient(context, provider, reporter);

    const caveat = adapter.caveat(provider);
    if (caveat) {
      reporter.warn(caveat);
    }

    if (seed) {
      const seedPath = path.join(
        context.rootPath,
        "prisma",
        `seed.${context.language === "typescript" ? "ts" : "js"}`,
      );
      reporter.note("Regenerating seed file...");
      const seedContent = await adapter.getSeedTemplate(context);
      await this.createFile(context, seedPath, seedContent);
    }

    reporter.note("Adding scripts to package.json...");
    await adapter.addScripts(context);
  }

  private async repair(
    context: ProjectContext,
    reporter: StepReporter,
    adapter: ORMAdapter,
    detection: Awaited<ReturnType<ORMAdapter["detect"]>>,
    provider: DatabaseProvider,
    seed: boolean,
  ): Promise<string[]> {
    const repairs: string[] = [];

    // When `--seed` drove this repair on an already-configured database, the
    // base pieces (deps, schema, client, scripts) were set up by the earlier
    // `dxg add database` — their "already there" skips are out-of-scope for a
    // `--seed` run and must not bury the actual seed work. Bare `dxg add
    // database` (seed === false) leaves the scope undefined, so its base
    // verification skips stay visible, as before. See withSkipScope.
    const base = <T>(fn: () => Promise<T>): Promise<T> =>
      seed ? withSkipScope(context, "out-of-scope", fn) : fn();

    await base(() => adapter.install(context, provider, reporter));

    if (!detection.hasSchema && !detection.hasConfig) {
      reporter.note("Initializing Prisma...");
      await adapter.initialize(context, provider, reporter);
      const newDetection = await adapter.detect(context);
      detection = newDetection;
      repairs.push("Initialized Prisma");
    }

    if (seed && !detection.hasTsx) {
      await installDependencies(
        [{ name: "tsx", version: "latest", dev: true }],
        context,
        reporter,
      );
    }

    if (seed) {
      await injectSeedConfig(context);
    }

    const schemaMsg = await base(() =>
      adapter.validateSchema(
        context,
        provider,
        detection.schemaPath,
        reporter,
      ),
    );
    if (schemaMsg) repairs.push(schemaMsg);

    if (!detection.hasClient) {
      await adapter.generateClient(context, provider, reporter);

      const caveat = adapter.caveat(provider);
      if (caveat) {
        reporter.warn(caveat);
      }

      repairs.push("Created Prisma client");
    } else {
      await base(async () =>
        recordOperation(context, {
          type: "skip",
          description: "Prisma client already exists",
        }),
      );
    }

    if (seed) {
      if (!detection.hasSeed) {
        const seedContent = await adapter.getSeedTemplate(context);
        await this.createFile(context, detection.seedPath, seedContent);
        repairs.push("Created seed file");
      } else {
        // Seed file skip stays visible: the user explicitly asked about seed.
        recordOperation(context, {
          type: "skip",
          description: "Seed file already exists",
        });
      }
    }

    await base(() => adapter.addScripts(context));

    return repairs;
  }

  private async freshInstall(
    context: ProjectContext,
    reporter: StepReporter,
    adapter: ORMAdapter,
    provider: DatabaseProvider,
    seed: boolean,
  ): Promise<void> {
    await adapter.install(context, provider, reporter);

    reporter.note("Initializing...");
    await adapter.initialize(context, provider, reporter);

    if (seed) {
      const detection = await adapter.detect(context);
      if (!detection.hasTsx) {
        await installDependencies(
          [{ name: "tsx", version: "latest", dev: true }],
          context,
          reporter,
        );
      }
      await injectSeedConfig(context);
    }

    const detection = await adapter.detect(context);
    await adapter.validateSchema(
      context,
      provider,
      detection.schemaPath,
      reporter,
    );

    await adapter.generateClient(context, provider, reporter);

    const caveat = adapter.caveat(provider);
    if (caveat) {
      reporter.warn(caveat);
    }

    if (seed) {
      const seedPath = path.join(
        context.rootPath,
        "prisma",
        `seed.${context.language === "typescript" ? "ts" : "js"}`,
      );
      reporter.note("Creating seed file...");
      const seedContent = await adapter.getSeedTemplate(context);
      await this.createFile(context, seedPath, seedContent);
    }

    reporter.note("Adding scripts to package.json...");
    await adapter.addScripts(context);
  }

  public printNextSteps(
    context: ProjectContext,
    seed?: boolean,
    provider?: string,
    orm?: string,
  ): void {
    const hasModifications = context.operations.some(
      (op) =>
        op.type === "create" || op.type === "modify" || op.type === "install",
    );

    if (!hasModifications) return;

    const pm = context.packageManager.name;
    const pmService = new PackageManagerService();

    const commands: Record<string, string> = {
      "prisma db push": "Push schema to database",
      "prisma generate": "Generate Prisma client",
      ...(seed ? { "prisma db seed": "Seed the database" } : {}),
      "prisma studio": "Open database GUI",
    };

    type DatabaseEnvVarsTable = Record<string, Record<string, string[]>>;

    const DATABASE_ENV_VARS: DatabaseEnvVarsTable = {
      prisma: {
        postgresql: [
          'DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE?schema=public"',
        ],
        "prisma-postgres": [
          'DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE?schema=public"',
        ],
        sqlite: ['DATABASE_URL="file:./dev.db"'],
        planetscale: [
          'DATABASE_URL="mysql://USER:PASSWORD@HOST/DATABASE?sslaccept=strict"',
        ],
        cockroachdb: [
          'DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE"',
        ],
        mysql: [
          'DATABASE_HOST="localhost"',
          'DATABASE_PORT="3306"',
          'DATABASE_USER="USER"',
          'DATABASE_PASSWORD="PASSWORD"',
          'DATABASE_NAME="DATABASE"',
        ],
        sqlserver: [
          'DATABASE_HOST="localhost"',
          'DATABASE_USER="USER"',
          'DATABASE_PASSWORD="PASSWORD"',
          'DATABASE_NAME="DATABASE"',
        ],
        mongodb: [],
      },
      drizzle: {
        postgresql: [
          'DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE"',
        ],
        sqlite: ['DATABASE_URL="file:./dev.db"'],
        mysql: [
          'DATABASE_HOST="localhost"',
          'DATABASE_USER="USER"',
          'DATABASE_PASSWORD="PASSWORD"',
          'DATABASE_NAME="DATABASE"',
        ],
        sqlserver: ['DATABASE_URL="mssql://USER:PASSWORD@HOST:PORT/DATABASE"'],
        cockroachdb: [
          'DATABASE_URL="postgresql://USER:PASSWORD@HOST:PORT/DATABASE"',
        ],
        planetscale: [
          'DATABASE_HOST="localhost"',
          'DATABASE_USERNAME="USER"',
          'DATABASE_PASSWORD="PASSWORD"',
        ],
      },
    };

    const resolvedOrm = orm ?? "prisma";
    const resolvedProvider = provider ?? "postgresql";
    const envVarEntries =
      DATABASE_ENV_VARS[resolvedOrm]?.[resolvedProvider] ??
      DATABASE_ENV_VARS.prisma.postgresql;

    if (!DATABASE_ENV_VARS[resolvedOrm]?.[resolvedProvider]) {
      terminal.warning(
        `No env vars found for (${resolvedOrm}, ${resolvedProvider}). Falling back to (prisma, postgresql).`,
      );
    }

    if (context.mode === "dry-run") {
      terminal.section("Next steps (after running without --dry-run):");
    } else {
      terminal.section("Next steps:");
    }

    terminal.verbose("1. Configure your environment variables:");
    for (const entry of envVarEntries) {
      const eqIndex = entry.indexOf("=");
      const varName = entry.slice(0, eqIndex);
      const example = entry.slice(eqIndex + 1);
      terminal.list([`${varName} ${example}`], 2);
    }
    terminal.verbose("2. Run database commands:");
    for (const [command, desc] of Object.entries(commands)) {
      const args = pmService.buildExecuteArgs(command.split(" "), pm);
      const cmd = args.join(" ");
      terminal.list([`${cmd}        ${desc}`], 2);
    }
  }

  private async createFile(
    context: ProjectContext,
    filePath: string,
    content: string,
  ): Promise<void> {
    await writeTrackedFile(context, filePath, content);
  }
}

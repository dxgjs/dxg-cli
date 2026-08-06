// Database generator — Orchestrator
// Supports Prisma (default) and Drizzle (future)

import type { ProjectContext } from "../../core/context/types";
import type {
  DatabaseGeneratorOptions,
  DatabaseProvider,
  DatabaseDetectionResult,
  ORMProvider,
} from "./types";
import type { ORMAdapter } from "./orm/types";
import { prismaAdapter } from "./orm/prisma";
import { PackageManagerService } from "../../services/package-manager/package-manager-service";
import type { StepReporter } from "../../core/pipeline/reporter";
import { CliError } from "../../core/errors";
import { terminal } from "../../core/terminal";
import { runTasks } from "../../core/task/run-tasks";
import type { GeneratorTask } from "../../core/task/types";
import {
  installTask,
  initializeTask,
  tsxTask,
  seedConfigTask,
  validateSchemaTask,
  generateClientTask,
  seedFileTask,
  scriptsTask,
} from "./tasks";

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

    if (detection.configured) {
      // Provider mismatch detection. PlanetScale is MySQL-compatible: the
      // schema's datasource provider is "mysql", so treat them as equivalent.
      const providersEquivalent =
        (detection.currentProvider === "mysql" && provider === "planetscale") ||
        (detection.currentProvider === "planetscale" && provider === "mysql");

      if (
        detection.currentProvider &&
        !providersEquivalent &&
        detection.currentProvider !== provider
      ) {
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

      reporter.note(
        context.force
          ? "Regenerating configuration..."
          : "Verifying configuration...",
      );
    } else {
      reporter.note(`No ${adapter.name} installation detected.`);
      reporter.note(`Installing ${adapter.name}...`);
    }

    const tasks = this.buildTasks(context, adapter, provider, seed, detection);
    await runTasks(tasks, detection, { ctx: context, reporter });
  }

  /**
   * Assemble the ordered database task list. One list drives all three former
   * flows (fresh / repair / force) — flow control now lives in which tasks are
   * included and how they are roled:
   *
   *   install → [initialize] → [tsx] → [seed-config] → [validate]
   *   → generate-client → [seed-file] → scripts
   *
   * `initialize` is included only when a fresh init is due; `tsx` only under
   * --seed when tsx is missing; `seed-config`/`seed-file` only under --seed;
   * `validate` is skipped under --force (which rewrites the schema).
   *
   * On a `--seed` run against an already-configured database, the base pieces
   * belong to the parent `dxg add database`, so they are tagged `precondition`
   * → their "already there" skips are out-of-scope (hidden). Bare / fresh /
   * force runs leave the base `primary`, keeping self-heal skips visible.
   */
  private buildTasks(
    context: ProjectContext,
    adapter: ORMAdapter,
    provider: DatabaseProvider,
    seed: boolean,
    detection: DatabaseDetectionResult,
  ): Array<GeneratorTask<DatabaseDetectionResult>> {
    const force = context.force;
    const configured = detection.configured;

    const subflagSeed = configured && !force && seed;
    const baseRole: GeneratorTask["role"] = subflagSeed
      ? "precondition"
      : "primary";
    const asBase = (
      task: GeneratorTask<DatabaseDetectionResult>,
    ): GeneratorTask<DatabaseDetectionResult> => ({ ...task, role: baseRole });

    // Initialize on a fresh install, on --force, or on a repair whose schema
    // and config are both missing.
    const runInitialize =
      !configured || force || (!detection.hasSchema && !detection.hasConfig);

    const tasks: Array<GeneratorTask<DatabaseDetectionResult>> = [
      asBase(installTask(adapter, provider)),
    ];

    if (runInitialize) {
      tasks.push(asBase(initializeTask(adapter, provider)));
    }

    // Seed's own work is always primary (the user asked for seed), so it stays
    // visible even on a sub-flag run.
    if (seed && !detection.hasTsx) tasks.push(tsxTask());
    if (seed) tasks.push(seedConfigTask());

    if (!force) {
      tasks.push(asBase(validateSchemaTask(adapter, provider)));
    }

    tasks.push(asBase(generateClientTask(adapter, provider, configured)));

    if (seed) tasks.push(seedFileTask(adapter, configured));

    tasks.push(asBase(scriptsTask(adapter)));

    return tasks;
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
}

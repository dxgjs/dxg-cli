// DXG CLI entry point
// Subcommand architecture: dxg add <feature>

import { Command } from "commander";
import path from "node:path";
import { getFs } from "../utils/fs";
import { loadConfig } from "../config/loader";
import { createBaseContext, recordOperation } from "../core/context/builder";
import { runPipeline } from "../core/pipeline/runner";
import { NextJsDetector } from "../detectors/framework/nextjs-detector";
import { LanguageDetector } from "../detectors/language-detector";
import { PackageManagerService } from "../services/package-manager/package-manager-service";
import type { Pipeline } from "../core/pipeline/types";
import type { ProjectContext } from "../core/context/types";
import type {
  DatabaseProvider,
  ORMProvider,
} from "../generators/database/types";
import {
  CliError,
  PreconditionError,
  UserCancelledError,
} from "../core/errors";
import { terminal, isDebugEnabled } from "../core/terminal";
import { buildJsonEnvelope, serializeEnvelope } from "./json-output";

declare const __DXG_VERSION__: string;

// Module-level context
let sharedContext: ProjectContext | null = null;

// --json mode: when on, stdout must carry exactly one JSON envelope, so
// all human output is silenced and the outcome is emitted at the end
// (postAction on success, the global catch on failure). `commandPath` is
// captured in preAction for the envelope's `command` field.
let jsonMode = false;
let commandPath = "";

function setContext(ctx: ProjectContext): void {
  sharedContext = ctx;
}

function getContext(): ProjectContext {
  if (!sharedContext) {
    throw new Error(
      "Context not initialized — detection pipeline may have failed.",
    );
  }
  return sharedContext;
}

const program = new Command();

// ─── CLI Metadata ────────────────────────────────────────
program
  .name("dxg")
  .description(
    "DXG Developer Toolkit — Project automation for modern web frameworks",
  )
  .version(__DXG_VERSION__)
  .option("--dry-run", "Preview changes without applying them")
  .option("--silent", "Suppress progress output")
  .option("--verbose", "Show detailed operation output")
  .option("--debug", "Show internal diagnostics and stack traces")
  .option("--force", "Force overwrite of existing files")
  .option("--yes", "Accept safe prompts automatically (non-interactive)")
  .option(
    "--no-interactive",
    "Never prompt; fail if a decision needs input (CI-friendly)",
  )
  .option(
    "--json",
    "Emit a single machine-readable JSON result to stdout (implies non-interactive)",
  )
  .hook("preAction", async (thisCommand, actionCommand) => {
    const options = thisCommand.opts();
    const debug = options.debug ?? isDebugEnabled();
    jsonMode = options.json === true;
    commandPath = resolveCommandPath(actionCommand);

    // In --json mode all human output is suppressed so stdout stays a
    // clean single JSON envelope; the outcome is emitted at the end.
    const silent = (options.silent ?? false) || jsonMode;

    terminal.configure({
      silent,
      verbose: options.verbose ?? false,
      debug,
    });

    const config = await loadConfig();

    const context = createBaseContext({
      config,
      mode: options.dryRun ? "dry-run" : "live",
      force: options.force ?? false,
      silent,
      verbose: (options.verbose ?? false) || debug,
      yes: options.yes ?? false,
      // Commander negates `--no-interactive` into `interactive: false`
      // (absent → defaults to true). Normalize to our positive flag.
      // --json also implies non-interactive: a prompt would corrupt the
      // JSON stream and block a non-TTY consumer forever.
      noInteractive: options.interactive === false || jsonMode,
    });

    // The command's real output mode (verbose here includes --debug,
    // unlike the pre-config above). Set it before detection so that
    // withConfiguration restores to exactly this afterwards.
    terminal.configure({
      silent: context.silent,
      verbose: context.verbose,
      debug,
    });

    const detectionPipeline = createDetectionPipeline();
    // These 4 steps (read package.json, detect package manager/language/
    // framework) are internal bookkeeping that runs before every single
    // command — a normal user gets no actionable information from
    // watching them tick by on every invocation. Only show their spinner
    // lines under --verbose; --silent still overrides in either case.
    // The command's own pipeline (the actual work being requested) is
    // untouched and keeps its normal spinner behavior. withConfiguration
    // guarantees the command's real mode is restored even if detection
    // throws (e.g. an unreadable package.json).
    const detectionSilent = options.silent ?? !context.verbose;
    await terminal.withConfiguration(
      { silent: detectionSilent, verbose: context.verbose, debug },
      () =>
        runPipeline(detectionPipeline, context, { silent: detectionSilent }),
    );

    setContext(context);
  })
  .hook("postAction", () => {
    // Success path: the command's action ran to completion. In --json
    // mode emit the outcome envelope now (the failure path is handled by
    // the global catch below). A no-op when --json is off.
    if (!jsonMode) return;
    emitJsonEnvelope(sharedContext, undefined);
  });

/** Resolve the full command path (e.g. "add auth") for the JSON envelope. */
function resolveCommandPath(command: Command): string {
  const names: string[] = [];
  let current: Command | null = command;
  while (current && current.name() !== "dxg") {
    names.unshift(current.name());
    current = current.parent;
  }
  return names.join(" ");
}

/** Print the single JSON envelope to stdout, bypassing the silenced terminal. */
function emitJsonEnvelope(
  context: ProjectContext | null,
  error: unknown,
): void {
  const envelope = buildJsonEnvelope({
    command: commandPath,
    version: __DXG_VERSION__,
    context,
    ...(error === undefined ? {} : { error }),
  });
  process.stdout.write(`${serializeEnvelope(envelope)}\n`);
}

// ─── Init ────────────────────────────────────────────────
program
  .command("init")
  .description("Initialize DXG configuration in an existing project")
  .action(async () => {
    const ctx = getContext();

    const fs = await getFs();
    const hasSrcDir = await fs.pathExists(path.join(ctx.rootPath, "src"));
    const root = hasSrcDir ? "src" : ".";
    const globalCssPath = hasSrcDir ? "src/app/globals.css" : "app/globals.css";

    // dxg.config.* must be loadable without @dxgjs/cli being a local
    // dependency of the scaffolded project — DXG is normally installed
    // globally, not as a project dependency, so a runtime `import {
    // defineConfig } from "@dxgjs/cli"` fails with "Cannot find package
    // '@dxgjs/cli'" the moment cosmiconfig transpiles and executes the
    // config file. `import type` is erased entirely by TypeScript's
    // transpiler (verified: typescript.transpileModule() strips it with
    // no trace), so it never reaches that runtime resolution step, while
    // still giving full editor type-checking on the config object.
    // .mjs (not .js) for JavaScript projects: package.json in a typical
    // Next.js project has no "type": "module" field, so a plain .js file
    // using `export default` makes Node guess-and-reparse it as ESM,
    // emitting a MODULE_TYPELESS_PACKAGE_JSON warning and a real (if
    // small) perf cost on every load. .mjs is unambiguous — no guessing.
    const configFileName =
      ctx.language === "typescript" ? "dxg.config.ts" : "dxg.config.mjs";
    const configPath = path.join(ctx.rootPath, configFileName);

    if (await fs.pathExists(configPath)) {
      if (ctx.force) {
        await fs.remove(configPath);
      } else {
        recordOperation(ctx, {
          type: "skip",
          description: `${configFileName} already exists`,
        });
        terminal.warning(
          `${configFileName} already exists; skipping overwrite`,
        );
        terminal.success("DXG is already set up");
        terminal.verbose("Use --force to overwrite the existing configuration");
        return;
      }
    }

    const detectedFramework = ctx.framework?.name ?? "next";
    const detectedLanguage = ctx.language;
    const detectedPM = ctx.packageManager.name;

    const configBody = `  // Framework: ${detectedFramework}
  // Language: ${detectedLanguage}
  // Package manager: ${detectedPM}

  paths: {
    root: "${root}",
    lib: "@/lib",
    components: "@/components",
    hooks: "@/hooks",
    globalCss: "${globalCssPath}",
  },

  generators: {
    tailwind: {
      version: "v4",
    },
    database: {
      orm: "prisma",
      provider: "postgresql",
      seed: false,
    },
    auth: {
      provider: "better-auth",
      orm: "prisma",
      examplePages: false,
      routeProtection: false,
    },
    ui: {
      theme: "default",
    },
  },
`;

    const configContent =
      ctx.language === "typescript"
        ? `import type { DxgConfig } from "@dxgjs/cli";

const config: DxgConfig = {
${configBody}};

export default config;
`
        : `/** @type {import("@dxgjs/cli").DxgConfig} */
const config = {
${configBody}};

export default config;
`;

    if (ctx.mode === "dry-run") {
      recordOperation(ctx, {
        type: "create",
        description: `Would create ${configFileName}`,
        filePath: configFileName,
      });
      terminal.success("DXG initialization preview completed");
      return;
    }

    await fs.writeFile(configPath, configContent, "utf-8");

    recordOperation(ctx, {
      type: "create",
      description: `Created ${configFileName}`,
      filePath: configFileName,
    });

    terminal.success("DXG initialized successfully");
    terminal.verbose(`Created ${configFileName}`);
    terminal.info("Next: run dxg add database, auth, tailwind, or ui");
  });

// ─── Add (parent) ────────────────────────────────────────
const add = program.command("add").description("Add a feature to your project");

// ─── Add Tailwind ────────────────────────────────────────
add
  .command("tailwind")
  .description("Install and configure Tailwind CSS")
  .option("-v <version>", "Tailwind version (v3 or v4)", "v4")
  .action(async (options: { v: string }) => {
    const ctx = getContext();
    requireFramework(ctx);

    const { buildPlan } = await import("../core/planner/plan-builder");
    const plan = await buildPlan("add-tailwind", ctx);

    // Override version from CLI flag
    const versionStep = plan.steps.find((s) => s.name === "install-tailwind");
    if (versionStep && options.v) {
      versionStep.execute = async (c, reporter) => {
        const { TailwindGenerator } =
          await import("../generators/tailwind/tailwind-generator");
        const gen = new TailwindGenerator();
        await gen.generate(c, reporter, { version: options.v as "v3" | "v4" });
      };
    }

    await runPipeline(plan, ctx);
    printOperationSummary(ctx);
  });

// ─── Add Database ────────────────────────────────────────
add
  .command("database")
  .description("Install and configure database ORM")
  .option(
    "--orm <orm>",
    "ORM provider (prisma; drizzle is not ready yet)",
    "prisma",
  )
  .option(
    "--provider <provider>",
    "Database provider (postgresql, mysql, sqlite, etc.)",
    "postgresql",
  )
  .option("--seed", "Enable seed configuration")
  .action(
    async (options: { orm: string; provider: string; seed?: boolean }) => {
      const ctx = getContext();
      requireFramework(ctx);

      const { buildPlan } = await import("../core/planner/plan-builder");
      const plan = await buildPlan("add-database", ctx);

      // Override with CLI flags
      const dbStep = plan.steps.find((s) => s.name === "install-database");
      if (dbStep) {
        dbStep.execute = async (c, reporter) => {
          const { DatabaseGenerator } =
            await import("../generators/database/database-generator");
          const gen = new DatabaseGenerator();
          await gen.generate(c, reporter, {
            orm: parseOrm(options.orm),
            provider: parseProvider(options.provider),
            seed: options.seed === true,
          });
        };
      }

      await runPipeline(plan, ctx);
      printOperationSummary(ctx);

      // Print next steps
      const { DatabaseGenerator } =
        await import("../generators/database/database-generator");
      const gen = new DatabaseGenerator();
      gen.printNextSteps(
        ctx,
        options.seed === true,
        options.provider,
        options.orm,
      );
    },
  );

// ─── Add Auth ────────────────────────────────────────────
add
  .command("auth")
  .description("Install and configure Better Auth")
  .option(
    "--examples",
    "Generate example sign-in/sign-up pages (requires Tailwind + shadcn/ui)",
  )
  .option(
    "--proxy",
    "Generate route protection proxy/middleware (requires route scanner)",
  )
  .action(async (options: { examples?: boolean; proxy?: boolean }) => {
    const ctx = getContext();
    requireFramework(ctx);
    requireAppRouter(ctx);

    if (options.examples !== undefined) {
      ctx.config.generators = {
        ...ctx.config.generators,
        auth: {
          ...ctx.config.generators?.auth,
          examplePages: options.examples,
        },
      };
    }

    if (options.proxy !== undefined) {
      ctx.config.generators = {
        ...ctx.config.generators,
        auth: {
          ...ctx.config.generators?.auth,
          routeProtection: options.proxy,
        },
      };
    }

    const { buildPlan } = await import("../core/planner/plan-builder");
    const plan = await buildPlan("add-auth", ctx);

    await runPipeline(plan, ctx);
    printOperationSummary(ctx);
  });

// ─── Add UI ──────────────────────────────────────────────
add
  .command("ui")
  .description("Initialize shadcn/ui and optionally add components")
  .option(
    "--components <components>",
    "Comma-separated list of shadcn/ui components to add",
  )
  .action(async (options: { components?: string }) => {
    const ctx = getContext();
    requireFramework(ctx);

    const { buildPlan } = await import("../core/planner/plan-builder");
    const plan = await buildPlan("add-ui", ctx);

    await runPipeline(plan, ctx);

    // Install specific components if requested
    if (options.components) {
      // Component names become CLI args and file paths — restrict to
      // the shadcn naming alphabet (lowercase, digits, dashes) so a
      // crafted value can neither reach the filesystem outside the ui
      // directory nor smuggle extra flags into the shadcn process.
      const raw = options.components
        .split(",")
        .map((c) => c.trim())
        .filter(Boolean);
      const invalid = raw.filter((c) => !/^[a-z0-9-]+$/.test(c));
      if (invalid.length > 0) {
        throw new CliError(
          `Invalid component name(s): ${invalid.join(", ")}\n` +
            "  Component names may only contain lowercase letters, digits and dashes.",
          { code: "INVALID_ARGUMENT" },
        );
      }
      const components = [...new Set(raw)];
      if (components.length > 0) {
        const { installShadcnComponents } =
          await import("../generators/ui/shadcn-components");
        const { createStepReporter } =
          await import("../core/pipeline/reporter");
        const reporter = createStepReporter({
          verbose: ctx.verbose,
          silent: ctx.silent,
        });
        await installShadcnComponents(components, ctx, reporter);
      }
    }

    printOperationSummary(ctx);
  });

// ─── Doctor ──────────────────────────────────────────────
program
  .command("doctor")
  .description("Audit your project for common issues")
  .action(async () => {
    const ctx = getContext();
    // Lazy import: doctor checks pull in all generators/detectors, which
    // bloats startup time for every other command if loaded eagerly.
    const { runDoctorChecks } = await import("../doctor");
    await runDoctorChecks(ctx);
  });

// ─── Migrate ─────────────────────────────────────────────
program
  .command("migrate")
  .description("Apply framework or tooling migrations")
  .option("--revert", "Revert the last applied migration")
  .action(async (options: { revert?: boolean }) => {
    const ctx = getContext();

    if (options.revert) {
      terminal.warning("Reverting merged migrations is not yet supported");
      return;
    }

    const { createMigrationRegistry } = await import("../migrations");
    const { runMigrations } = await import("../core/migration/runner");

    const registry = createMigrationRegistry();
    const result = await runMigrations(registry, ctx);

    if (result.applied.length > 0) {
      terminal.success(`${result.applied.length} migration(s) applied`);
      terminal.verbose(
        "Add .dxg-migrations.json to .gitignore to keep migration state local",
      );
    }
    if (result.skipped.length > 0) {
      terminal.verbose(`${result.skipped.length} migration(s) skipped`);
    }
    if (result.failed.length > 0) {
      terminal.warning(`${result.failed.length} migration(s) failed`);
    }
  });

// ─── Helpers ─────────────────────────────────────────────

function createDetectionPipeline(): Pipeline {
  return {
    name: "detection",
    steps: [
      {
        name: "Read package.json",
        async execute(ctx) {
          const fs = await getFs();
          const packageJsonPath = path.join(ctx.rootPath, "package.json");
          if (await fs.pathExists(packageJsonPath)) {
            const pkg = await fs.readJson(packageJsonPath);
            ctx.dependencies = pkg.dependencies ?? {};
            ctx.devDependencies = pkg.devDependencies ?? {};
          }
        },
      },
      {
        name: "Detect package manager",
        async execute(ctx) {
          const pm = new PackageManagerService();
          const name = await pm.detect(ctx.rootPath);
          ctx.packageManager = { name };
        },
      },
      {
        name: "Detect language",
        async execute(ctx) {
          const detector = new LanguageDetector();
          const result = await detector.detect(ctx);
          if (result) detector.apply(ctx, result);
        },
      },
      {
        name: "Detect framework",
        async execute(ctx) {
          const detector = new NextJsDetector();
          const result = await detector.detect(ctx);
          if (result) detector.apply(ctx, result);
        },
      },
    ],
  };
}

function requireFramework(
  ctx: ProjectContext,
): asserts ctx is ProjectContext & {
  framework: NonNullable<ProjectContext["framework"]>;
} {
  if (!ctx.framework) {
    throw new PreconditionError(
      "No supported framework was detected",
      [
        "Run this command from a Next.js project directory",
        "Make sure next is listed in package.json dependencies",
      ],
      "FRAMEWORK_NOT_DETECTED",
    );
  }
}

function requireAppRouter(ctx: ProjectContext): void {
  if (ctx.framework?.router !== "app") {
    const routerLabel =
      ctx.framework?.router === "pages" ? "Pages Router" : "unknown router";
    throw new PreconditionError(
      `Better Auth requires the Next.js App Router; detected ${routerLabel}`,
      [
        "Migrate the project to the App Router",
        "Or configure Better Auth manually: https://www.better-auth.com/docs",
      ],
      "ROUTER_UNSUPPORTED",
    );
  }
}

const DATABASE_PROVIDERS: readonly DatabaseProvider[] = [
  "postgresql",
  "mysql",
  "sqlite",
  "sqlserver",
  "mongodb",
  "cockroachdb",
];

const ORM_PROVIDERS: readonly ORMProvider[] = ["prisma", "drizzle"];

function parseProvider(value: string): DatabaseProvider {
  if ((DATABASE_PROVIDERS as readonly string[]).includes(value)) {
    return value as DatabaseProvider;
  }
  throw new CliError(
    `Unknown database provider: ${value}\n` +
      `  Supported providers: ${DATABASE_PROVIDERS.join(", ")}`,
    { code: "INVALID_ARGUMENT" },
  );
}

function parseOrm(value: string): ORMProvider {
  if ((ORM_PROVIDERS as readonly string[]).includes(value)) {
    return value as ORMProvider;
  }
  throw new CliError(
    `Unknown ORM: ${value}\n  Supported ORMs: ${ORM_PROVIDERS.join(", ")}`,
    { code: "INVALID_ARGUMENT" },
  );
}

function printOperationSummary(context: ProjectContext): void {
  if (context.operations.length === 0) return;

  // context.verbose is the single source of truth the rest of the
  // pipeline (reporter, runner) already reads from — re-reading
  // program.opts().verbose here risked drifting out of sync with it,
  // e.g. if --verbose is ever passed in a position commander doesn't
  // bubble up to the root the same way it bubbles up to the preAction
  // hook that builds context.
  //
  // Detail is also always shown for --force runs, regardless of
  // --verbose: --force is the one mode where files get overwritten, so
  // it's the moment a user most needs to see exactly what happened, not
  // just a count.
  const showDetail = context.verbose || context.force;

  terminal.verbose("Operation summary:");

  const groups: Record<string, { description: string; stepName?: string }[]> = {
    create: [],
    regenerate: [],
    modify: [],
    install: [],
    skip: [],
    error: [],
  };

  const distinctStepNames = new Set<string>();

  for (const op of context.operations) {
    groups[op.type].push({
      description: op.description,
      stepName: op.stepName,
    });
    if (op.stepName) distinctStepNames.add(op.stepName);
  }

  // Only worth labeling operations by step when more than one step
  // actually contributed to this run — for a single-step command (e.g.
  // `dxg add ui`'s "install-ui" step) every line would carry the same
  // redundant prefix.
  const showStepNames = distinctStepNames.size > 1;

  const labels: Record<string, { icon: string; countLabel: string }> = {
    create: { icon: "✔", countLabel: "Created" },
    regenerate: { icon: "↻", countLabel: "Regenerated" },
    modify: { icon: "●", countLabel: "Modified" },
    install: { icon: "↓", countLabel: "Installed" },
    skip: { icon: "○", countLabel: "Skipped" },
    error: { icon: "✖", countLabel: "Errors" },
  };

  for (const [type, items] of Object.entries(groups)) {
    if (items.length === 0) continue;

    const label = labels[type];

    if (showDetail) {
      terminal.verbose(`${label.countLabel}: ${items.length}`);
      for (const item of items) {
        const prefix =
          showStepNames && item.stepName ? `[${item.stepName}] ` : "";
        terminal.verbose(`${label.icon} ${prefix}${item.description}`);
      }
    } else {
      terminal.verbose(`${label.countLabel}: ${items.length}`);
    }
  }
}

// ─── Parse ───────────────────────────────────────────────
program.parseAsync().catch((error) => {
  // Cancellation: clack's cancel() already rendered its own UI for
  // this, so stay silent and just exit with the right code.
  if (error instanceof UserCancelledError) {
    // In --json mode there is no clack UI (prompts are disabled), so
    // still emit an envelope describing the cancellation.
    if (jsonMode) emitJsonEnvelope(sharedContext, error);
    process.exitCode = error.exitCode;
    return;
  }

  // --json mode: the outcome is a single JSON envelope on stdout, not a
  // human-facing error block. Emit it and exit with the right code.
  if (jsonMode) {
    emitJsonEnvelope(sharedContext, error);
    process.exitCode = error instanceof CliError ? error.exitCode : 1;
    return;
  }

  // Any other expected CLI error (declined prompt, missing
  // precondition, etc.) — single point of user-facing output.
  if (error instanceof CliError) {
    terminal.error(error, {
      title:
        error instanceof PreconditionError
          ? "Precondition failed"
          : "Command failed",
      code: error.code,
      fix: error.fix ?? "Review the reason above and retry the command",
    });
    process.exitCode = error.exitCode;
    return;
  }

  // Unexpected error — a real bug, not a control-flow error.
  terminal.error(error, {
    title: "Unexpected error",
    code: "INTERNAL_ERROR",
    fix: "Run the command again with --debug and report the diagnostic output",
    cause: error,
  });

  process.exitCode = 1;
});

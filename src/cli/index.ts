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
} from "../core/errors";
import { terminal, isDebugEnabled, terminalSymbols, displayPath } from "../core/terminal";
import { buildJsonEnvelope, serializeEnvelope, toJsonOperation, toJsonError, type JsonEnvelope, type JsonOperation, type JsonError } from "./json-output";
import { printOperationSummary } from "./operation-summary";
import type { Result } from "../core/result";
import type { DoctorOutput } from "../doctor/types";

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
    // If we have already emitted JSON (via the command's own action), skip the standard emission.
    if (sharedContext?._jsonEmitted) {
      delete sharedContext._jsonEmitted;
      return;
    }
    // Success path: the command's action ran to completion. In --json
    // mode emit the outcome envelope now (the failure path is handled by
    // the global catch below). A no-op when --json is off.
    if (!jsonMode) return;
    emitJsonEnvelope(sharedContext, undefined);
  });

// Global error handler for command execution errors
program.on('error', (err) => {
  if (jsonMode) {
    // In JSON mode, output JSON error envelope
    emitJsonEnvelope(sharedContext, err);
  } else {
    // In non-JSON mode, use Terminal.error for proper formatting
    terminal.error(err);
  }
  // Exit with the error's exitCode if available, otherwise default to 1
  const exitCode = err instanceof CliError ? err.exitCode : 1;
  process.exit(exitCode);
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

/**
 * Build a JSON envelope for the doctor command output.
 */
function buildDoctorJsonEnvelope(
  result: DoctorOutput,
  version: string,
  context: ProjectContext | null
): JsonEnvelope {
  const { analysis, checkResults } = result;

  // Compute overall status for the result
  let hasErrors = false;
  let hasWarnings = false;

  for (const { items } of checkResults) {
    for (const item of items) {
      if (item.status === "error") {
        hasErrors = true;
        break;
      }
      if (item.status === "warning") {
        hasWarnings = true;
      }
    }
    if (hasErrors) break;
  }

  // Doctor command doesn't have traditional operations like file creation, etc.
  // So we return an empty operations array
  const operations: JsonOperation[] = [];

  // Convert analysis to diagnostics
  const diagnostics: Record<string, any> = {
    framework: analysis.framework,
    language: analysis.language,
    packageManager: analysis.packageManager,
    tailwind: analysis.tailwind,
    ui: analysis.ui,
    database: analysis.database,
    auth: analysis.auth,
    structure: analysis.structure,
  };

  // Convert check results to warnings and errors
  const warnings: Array<{ code?: string; message: string }> = [];
  const errors: Array<{ title: string; code?: string; reason: string; fixes?: string[] }> = [];

  for (const { label, items } of checkResults) {
    for (const item of items) {
      if (item.status === "warning") {
        warnings.push({
          message: `${label}: ${item.message}`,
          ...(item.action !== undefined ? { code: `${label.toLowerCase().replace(/\s+/g, '-')}-warning` } : {}),
        });
      } else if (item.status === "error") {
        errors.push({
          title: `${label} check failed`,
          reason: item.message,
          ...(item.action !== undefined ? { fixes: [item.action] } : {}),
          ...(label !== undefined ? { code: `${label.toLowerCase().replace(/\s+/g, '-')}-error` } : {}),
        });
      }
    }
  }

  // Determine result status
  let resultStatus: 'success' | 'error' | 'warning' = 'success';
  if (hasErrors) {
    resultStatus = 'error';
  } else if (hasWarnings) {
    resultStatus = 'warning';
  }

  return {
    dxg: 1,
    command: "doctor",
    result: {
      status: resultStatus,
      message: hasErrors
        ? `${errors.length} error${errors.length === 1 ? '' : 's'} detected`
        : hasWarnings
          ? `${warnings.length} warning${warnings.length === 1 ? '' : 's'} detected`
          : 'All checks passed',
    },
    operations,
    diagnostics,
    warnings,
    nextSteps: [], // Doctor doesn't provide specific next steps in JSON
    dryRun: (context?.mode === "dry-run") || false,
    errors,
  };
}

/**
 * Format doctor output in verbose mode.
 */
function formatDoctorOutputVerbose(ctx: ProjectContext, result: DoctorOutput): void {
  const { analysis, checkResults } = result;

  // Header
  terminal.info("Project health check");
  terminal.blank();

  // Analysis overview (similar to printAnalysisSummary but using terminal.success/warning/etc.)
  terminal.verbose("Project overview:");

  // Framework
  const fw = analysis.framework;
  if (fw) {
    terminal.verbose(
      `Framework: ${fw.detected ? (fw.name ?? "detected") : "not detected"}${fw.version ? ` ${fw.version}` : ""}`,
    );
    if (fw.configFiles.length > 0) {
      terminal.verbose(`Config: ${fw.configFiles.join(", ")}`);
    }
  } else {
    terminal.verbose("Framework: not detected");
  }

  // Language
  terminal.verbose(`Language: ${analysis.language.type}`);

  // Package manager
  terminal.verbose(`Package manager: ${analysis.packageManager.name}`);

  // Tailwind
  const tw = analysis.tailwind;
  terminal.verbose(
    `Tailwind: ${tw.configured ? tw.version : "not configured"}`,
  );

  // shadcn/ui
  const ui = analysis.ui;
  terminal.verbose(
    `shadcn/ui: ${ui.configured ? "initialized" : "not initialized"}`,
  );

  // Database
  const db = analysis.database;
  terminal.verbose(
    `Database: ${db.configured ? `${db.orm} (${db.provider})` : "not configured"}`,
  );

  // Auth
  const auth = analysis.auth;
  terminal.verbose(
    `Auth: ${auth.configured ? (auth.provider ?? "configured") : "not configured"}`,
  );

  // Structure
  const s = analysis.structure;
  terminal.verbose(`Structure: ${s.hasSrcDir ? "src/" : "root"}`);
  terminal.verbose(`Components: ${displayPath(s.componentsDir, ctx.rootPath)}`);
  terminal.verbose(`Lib: ${displayPath(s.libDir, ctx.rootPath)}`);

  terminal.blank();
  terminal.verbose("Detailed checks:");

  // Individual checks
  for (const { label, items } of checkResults) {
    terminal.verbose(`${label}:`);

    for (const item of items) {
      if (item.status === "ok") {
        terminal.success(item.message);
      } else if (item.status === "warning") {
        terminal.warning(item.message);
      } else {
        terminal.error(item.message, {
          title: `${label} check failed`,
          fix: item.action ?? "Review the project configuration",
        });
      }
      if (item.action) {
        terminal.verbose(`Fix: ${item.action}`);
      }
    }
    terminal.blank();
  }

  // Final summary
  let allOk = true;
  for (const checkResult of checkResults) {
    for (const item of checkResult.items) {
      if (item.status !== "ok") {
        allOk = false;
        break;
      }
    }
    if (!allOk) break;
  }

  if (allOk) {
    terminal.success("All checks passed");
  } else {
    terminal.warning("Some checks need attention; review the messages above");
  }
}

/**
 * Format doctor output in normal mode.
 */
function formatDoctorOutputNormal(_ctx: ProjectContext, result: DoctorOutput): void {
  const { checkResults } = result;

  // We'll create a summary similar to the verbose mode but without the details.
  // We'll print groups with status and any warnings/errors.

  // Header
  terminal.info("Project health check");

  // Individual checks
  for (const { label, items } of checkResults) {
    // Determine the worst status in the group
    let status: "ok" | "warning" | "error" = "ok";
    for (const item of items) {
      if (item.status === "error") {
        status = "error";
        break;
      }
      if (item.status === "warning") {
        status = "warning";
      }
    }

    // Print the group label and status
    let prefix: string = "";
    if (status === "error") {
      prefix = `${terminalSymbols.error} `;
    } else if (status === "warning") {
      prefix = `${terminalSymbols.warning} `;
    } else {
      prefix = `${terminalSymbols.success} `;
    }
    terminal.raw(`${prefix}${label}`);

    // Print each item in the group
    for (const item of items) {
      let itemPrefix = "  ";
      if (item.status === "ok") {
        itemPrefix += `${terminalSymbols.success} `;
      } else if (item.status === "warning") {
        itemPrefix += `${terminalSymbols.warning} `;
      } else {
        itemPrefix += `${terminalSymbols.error} `;
      }
      terminal.raw(`${itemPrefix}${item.message}`);
      if (item.action) {
        terminal.raw(`    Fix: ${item.action}`);
      }
    }
    terminal.blank();
  }

  // Final summary
  let allOk = true;
  let warningCount = 0;
  let errorCount = 0;
  for (const { items } of checkResults) {
    for (const item of items) {
      if (item.status === "warning") warningCount++;
      if (item.status === "error") {
        errorCount++;
        allOk = false;
      }
    }
  }

  if (allOk && warningCount === 0) {
    terminal.success("All checks passed");
  } else {
    let summary = "";
    if (errorCount > 0) summary += `${errorCount} error${errorCount === 1 ? "" : "s"}, `;
    if (warningCount > 0) summary += `${warningCount} warning${warningCount === 1 ? "" : "s"}, `;
    if (summary.length > 2) {
      summary = summary.slice(0, -2); // remove trailing ", "
    }
    terminal.warning(`${summary} need attention`);
  }
}// ─── Init ────────────────────────────────────────────────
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

    const configBody = `  paths: {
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
    const result = ctx._commandResult as Result | undefined;
    delete ctx._commandResult;
    if (jsonMode) {
      // Determine result status
      let hasErrors = false;
      let hasWarnings = false;

      if (result) {
        if (result.errors && result.errors.length > 0) {
          hasErrors = true;
        }
        if (result.warnings && result.warnings.length > 0) {
          hasWarnings = true;
        }
      }

      // Convert diagnostics from Result to the format expected by the contract
      const diagnostics: Record<string, any> = {};
      if (result && result.diagnostics) {
        for (const diagnostic of result.diagnostics) {
          if (!diagnostics[diagnostic.type]) {
            diagnostics[diagnostic.type] = [];
          }
          diagnostics[diagnostic.type].push(diagnostic);
        }
      }

      // Convert warnings from Result to the format expected by the contract
      const warnings: Array<{ code?: string; message: string }> = [];
      if (result && result.warnings) {
        for (const warning of result.warnings) {
          warnings.push({
            message: warning.message,
            ...(warning.code !== undefined ? { code: warning.code } : {}),
          });
        }
      }

      // Convert nextSteps from Result to the format expected by the contract
      const nextSteps: Array<{ description: string; command?: string }> = [];
      if (result && result.nextSteps) {
        for (const step of result.nextSteps) {
          nextSteps.push({
            description: step.description,
            ...(step.command !== undefined ? { command: step.command } : {}),
          });
        }
      }

      const envelope: JsonEnvelope = {
        dxg: 1,
        command: commandPath,
        result: {
          status: hasErrors
            ? 'error'
            : hasWarnings
              ? 'warning'
              : 'success',
          message: hasErrors
            ? `${result?.errors?.length ?? 0} error${(result?.errors?.length ?? 0) === 1 ? '' : 's'}`
            : hasWarnings
              ? `${result?.warnings?.length ?? 0} warning${(result?.warnings?.length ?? 0) === 1 ? '' : 's'}`
              : 'All operations completed successfully',
        },
        operations: ctx.operations
          ? ctx.operations.map(toJsonOperation)
          : [],
        diagnostics,
        warnings,
        nextSteps,
        dryRun: (result && result.dryRun) || false,
        errors: hasErrors
          ? (result && result.errors)
            ? result.errors.map(err => {
                const base = {
                  title: err.message,
                  reason: err.message,
                };
                if (err instanceof CliError && err.fix !== undefined) {
                  return {
                    ...base,
                    fixes: Array.isArray(err.fix) ? err.fix : [err.fix],
                  };
                }
                return base;
              })
            : []
          : [],
      };

      process.stdout.write(`${serializeEnvelope(envelope)}\n`);
      // Set a flag to tell the postAction hook to skip
      if (ctx) ctx._jsonEmitted = true;
      return;
    }

    if (ctx.verbose || ctx.force) {
      printOperationSummary(ctx);
    } else {
      // In normal mode, print only the count lines of the operation summary
      const { summarizeOperations } = await import("./operation-summary");
      const summary = summarizeOperations(ctx);
      if (summary.groups.length === 0) return;
      for (const group of summary.groups) {
        terminal.raw(`${group.countLabel}: ${group.items.length}\n`);
      }
    }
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
      const result = ctx._commandResult as Result | undefined;
      delete ctx._commandResult;
      if (jsonMode) {
        // Determine result status
        let hasErrors = false;
        let hasWarnings = false;

        if (result) {
          if (result.errors && result.errors.length > 0) {
            hasErrors = true;
          }
          if (result.warnings && result.warnings.length > 0) {
            hasWarnings = true;
          }
        }

        // Convert diagnostics from Result to the format expected by the contract
        const diagnostics: Record<string, any> = {};
        if (result && result.diagnostics) {
          for (const [key, value] of Object.entries(result.diagnostics)) {
            diagnostics[key] = value;
          }
        }

        // Convert warnings from Result to the format expected by the contract
        const warnings: Array<{ code?: string; message: string }> = [];
        if (result && result.warnings) {
          for (const warning of result.warnings) {
            warnings.push({
              message: warning.message,
              ...(warning.code !== undefined ? { code: warning.code } : {}),
            });
          }
        }

        // Convert nextSteps from Result to the format expected by the contract
        const nextSteps: Array<{ description: string; command?: string }> = [];
        if (result && result.nextSteps) {
          for (const step of result.nextSteps) {
            nextSteps.push({
              description: step.description,
              ...(step.command !== undefined ? { command: step.command } : {}),
            });
          }
        }

        const envelope: JsonEnvelope = {
          dxg: 1,
          command: commandPath,
          result: {
            status: hasErrors
              ? 'error'
              : hasWarnings
                ? 'warning'
                : 'success',
            message: hasErrors
              ? `${result?.errors?.length ?? 0} error${(result?.errors?.length ?? 0) === 1 ? '' : 's'}`
              : hasWarnings
                ? `${result?.warnings?.length ?? 0} warning${(result?.warnings?.length ?? 0) === 1 ? '' : 's'}`
                : 'All operations completed successfully',
          },
          operations: ctx.operations
            ? ctx.operations.map(toJsonOperation)
            : [],
          diagnostics,
          warnings,
          nextSteps,
          dryRun: (result && result.dryRun) || false,
          errors: hasErrors
            ? (result && result.errors)
              ? result.errors.map(err => {
                  const base = {
                    title: err.message,
                    reason: err.message,
                  };
                  if (err instanceof CliError && err.fix !== undefined) {
                    return {
                      ...base,
                      fixes: Array.isArray(err.fix) ? err.fix : [err.fix],
                    };
                  }
                  return base;
                })
              : []
            : [],
        };

        process.stdout.write(`${serializeEnvelope(envelope)}\n`);
        // Set a flag to tell the postAction hook to skip
        if (ctx) ctx._jsonEmitted = true;
        return;
      }

      if (ctx.verbose || ctx.force) {
        printOperationSummary(ctx);
      } else {
        // In normal mode, print only the count lines of the operation summary
        const { summarizeOperations } = await import("./operation-summary");
        const summary = summarizeOperations(ctx);
        if (summary.groups.length === 0) return;
        for (const group of summary.groups) {
          terminal.raw(`${group.countLabel}: ${group.items.length}\n`);
        }
      }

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
    const result = ctx._commandResult as Result | undefined;
    delete ctx._commandResult;
    if (jsonMode) {
      // Determine result status
      let hasErrors = false;
      let hasWarnings = false;

      if (result) {
        if (result.errors && result.errors.length > 0) {
          hasErrors = true;
        }
        if (result.warnings && result.warnings.length > 0) {
          hasWarnings = true;
        }
      }

      // Convert diagnostics from Result to the format expected by the contract
      const diagnostics: Record<string, any> = {};
      if (result && result.diagnostics) {
        for (const diagnostic of result.diagnostics) {
          if (!diagnostics[diagnostic.type]) {
            diagnostics[diagnostic.type] = [];
          }
          diagnostics[diagnostic.type].push(diagnostic);
        }
      }

      // Convert warnings from Result to the format expected by the contract
      const warnings: Array<{ code?: string; message: string }> = [];
      if (result && result.warnings) {
        for (const warning of result.warnings) {
          warnings.push({
            message: warning.message,
            ...(warning.code !== undefined ? { code: warning.code } : {}),
          });
        }
      }

      // Convert nextSteps from Result to the format expected by the contract
      const nextSteps: Array<{ description: string; command?: string }> = [];
      if (result && result.nextSteps) {
        for (const step of result.nextSteps) {
          nextSteps.push({
            description: step.description,
            ...(step.command !== undefined ? { command: step.command } : {}),
          });
        }
      }

      const envelope: JsonEnvelope = {
        dxg: 1,
        command: commandPath,
        result: {
          status: hasErrors
            ? 'error'
            : hasWarnings
              ? 'warning'
              : 'success',
          message: hasErrors
            ? `${result?.errors?.length ?? 0} error${(result?.errors?.length ?? 0) === 1 ? '' : 's'}`
            : hasWarnings
              ? `${result?.warnings?.length ?? 0} warning${(result?.warnings?.length ?? 0) === 1 ? '' : 's'}`
              : 'All operations completed successfully',
        },
        operations: ctx.operations
          ? ctx.operations.map(toJsonOperation)
          : [],
        diagnostics,
        warnings,
        nextSteps,
        dryRun: (result && result.dryRun) || false,
        errors: hasErrors
          ? (result && result.errors)
            ? result.errors.map(err => {
                const base = {
                  title: err.message,
                  reason: err.message,
                };
                if (err instanceof CliError && err.fix !== undefined) {
                  return {
                    ...base,
                    fixes: Array.isArray(err.fix) ? err.fix : [err.fix],
                  };
                }
                return base;
              })
            : []
          : [],
      };

      process.stdout.write(`${serializeEnvelope(envelope)}\n`);
      // Set a flag to tell the postAction hook to skip
      if (ctx) ctx._jsonEmitted = true;
      return;
    }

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
    const result = ctx._commandResult as Result | undefined;
    delete ctx._commandResult;
    if (jsonMode) {
      // Determine result status
      let hasErrors = false;
      let hasWarnings = false;

      if (result) {
        if (result.errors && result.errors.length > 0) {
          hasErrors = true;
        }
        if (result.warnings && result.warnings.length > 0) {
          hasWarnings = true;
        }
      }

      // Convert diagnostics from Result to the format expected by the contract
      const diagnostics: Record<string, any> = {};
      if (result && result.diagnostics) {
        for (const diagnostic of result.diagnostics) {
          if (!diagnostics[diagnostic.type]) {
            diagnostics[diagnostic.type] = [];
          }
          diagnostics[diagnostic.type].push(diagnostic);
        }
      }

      // Convert warnings from Result to the format expected by the contract
      const warnings: Array<{ code?: string; message: string }> = [];
      if (result && result.warnings) {
        for (const warning of result.warnings) {
          warnings.push({
            message: warning.message,
            ...(warning.code !== undefined ? { code: warning.code } : {}),
          });
        }
      }

      // Convert nextSteps from Result to the format expected by the contract
      const nextSteps: Array<{ description: string; command?: string }> = [];
      if (result && result.nextSteps) {
        for (const step of result.nextSteps) {
          nextSteps.push({
            description: step.description,
            ...(step.command !== undefined ? { command: step.command } : {}),
          });
        }
      }

      const envelope: JsonEnvelope = {
        dxg: 1,
        command: commandPath,
        result: {
          status: hasErrors
            ? 'error'
            : hasWarnings
              ? 'warning'
              : 'success',
          message: hasErrors
            ? `${result?.errors?.length ?? 0} error${(result?.errors?.length ?? 0) === 1 ? '' : 's'}`
            : hasWarnings
              ? `${result?.warnings?.length ?? 0} warning${(result?.warnings?.length ?? 0) === 1 ? '' : 's'}`
              : 'All operations completed successfully',
        },
        operations: ctx.operations
          ? ctx.operations.map(toJsonOperation)
          : [],
        diagnostics,
        warnings,
        nextSteps,
        dryRun: (result && result.dryRun) || false,
        errors: hasErrors
          ? (result && result.errors)
            ? result.errors.map(err => {
                const base = {
                  title: err.message,
                  reason: err.message,
                };
                if (err instanceof CliError && err.fix !== undefined) {
                  return {
                    ...base,
                    fixes: Array.isArray(err.fix) ? err.fix : [err.fix],
                  };
                }
                return base;
              })
            : []
          : [],
      };

      process.stdout.write(`${serializeEnvelope(envelope)}\n`);
      // Set a flag to tell the postAction hook to skip
      if (ctx) ctx._jsonEmitted = true;
      return;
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
    const result = await runDoctorChecks(ctx);

    if (jsonMode) {
      // Output JSON
      const envelope = buildDoctorJsonEnvelope(result, __DXG_VERSION__, ctx);
      process.stdout.write(`${serializeEnvelope(envelope)}\n`);
      // Set a flag to tell the postAction hook to skip
      if (ctx) ctx._jsonEmitted = true;
      return;
    }

    if (ctx.silent) {
      // Output nothing
      return;
    }

    if (ctx.verbose) {
      formatDoctorOutputVerbose(ctx, result);
    } else {
      // Normal mode
      formatDoctorOutputNormal(ctx, result);
    }
  });

// ─── Helpers ─────────────────────────────────────────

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
  "planetscale",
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
    { code: "INVALID_ARGUMENT" }
  );
}

// Parse command line arguments
program.parseAsync(process.argv).catch((err) => {
  // Fallback in case the global error handler doesn't catch it
  if (jsonMode) {
    emitJsonEnvelope(sharedContext, err);
  } else {
    terminal.error(err);
  }
  // Exit with the error's exitCode if available, otherwise default to 1
  const exitCode = err instanceof CliError ? err.exitCode : 1;
  process.exit(exitCode);
});
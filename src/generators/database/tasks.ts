// Database generator tasks.
//
// The three former flows (freshInstall / repair / forceRegenerate) collapse
// onto one ordered task list assembled in database-generator.ts:
//
//   install → initialize → tsx → seed-config → validate → generate-client
//   → seed-file → scripts
//
// Flow control that used to live in the three methods now lives in (a) which
// tasks the generator includes (initialize only when needed, tsx/seed-config/
// seed-file only under --seed) and (b) each task's role, which runTasks turns
// into the right skip classification. The ORMAdapter keeps deps / templates /
// caveat but no longer drives control flow.

import { recordOperation } from "../../core/context/builder";
import { writeTrackedFile } from "../../core/fs/write-tracked-file";
import { installDependencies } from "../../installers/dependency-installer";
import type { GeneratorTask } from "../../core/task/types";
import type { DatabaseDetectionResult, DatabaseProvider } from "./types";
import type { ORMAdapter } from "./orm/types";
import { injectSeedConfig } from "./orm/prisma/seed-config";

type DbTask = GeneratorTask<DatabaseDetectionResult>;

/** Install ORM + provider dependencies (idempotent; records skips when present). */
export function installTask(
  adapter: ORMAdapter,
  provider: DatabaseProvider,
): DbTask {
  return {
    name: "install-deps",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      await adapter.install(ctx, provider, reporter);
      return { status: "applied", messages: [] };
    },
  };
}

/** Run `prisma init` (schema + config). Included only when initialization is due. */
export function initializeTask(
  adapter: ORMAdapter,
  provider: DatabaseProvider,
): DbTask {
  return {
    name: "initialize",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      await adapter.initialize(ctx, provider, reporter);
      return { status: "applied", messages: [] };
    },
  };
}

/** Install tsx (dev). Included only under --seed when tsx is absent. */
export function tsxTask(): DbTask {
  return {
    name: "tsx",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      await installDependencies(
        [{ name: "tsx", version: "latest", dev: true }],
        ctx,
        reporter,
      );
      return { status: "applied", messages: [] };
    },
  };
}

/** Wire the prisma.seed config entry. Included only under --seed. */
export function seedConfigTask(): DbTask {
  return {
    name: "seed-config",
    guard: () => "run",
    async apply(_detection, { ctx }) {
      await injectSeedConfig(ctx);
      return { status: "applied", messages: [] };
    },
  };
}

/** Validate/repair the schema. Included only when NOT --force (force rewrites it). */
export function validateSchemaTask(
  adapter: ORMAdapter,
  provider: DatabaseProvider,
): DbTask {
  return {
    name: "validate-schema",
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      const msg = await adapter.validateSchema(
        ctx,
        provider,
        detection.schemaPath,
        reporter,
      );
      return { status: msg ? "applied" : "verified", messages: msg ? [msg] : [] };
    },
  };
}

/**
 * Generate the ORM client. On a non-force repair where the client already
 * exists, records the "already exists" skip directly (the message the previous
 * repair flow used) rather than delegating to the adapter's own "already
 * configured" skip — preserving the exact wording. Otherwise delegates to the
 * adapter and surfaces its provider caveat.
 */
export function generateClientTask(
  adapter: ORMAdapter,
  provider: DatabaseProvider,
  isConfigured: boolean,
): DbTask {
  return {
    name: "generate-client",
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      if (isConfigured && !ctx.force && detection.hasClient) {
        recordOperation(ctx, {
          type: "skip",
          description: "Prisma client already exists",
        });
        return { status: "verified", messages: [] };
      }

      await adapter.generateClient(ctx, provider, reporter);
      const caveat = adapter.caveat(provider);
      if (caveat) reporter.warn(caveat);
      return { status: "applied", messages: [] };
    },
  };
}

/**
 * Write the seed file. Included only under --seed. On a non-force repair where
 * the seed already exists, records a visible skip (the user explicitly asked
 * about seed, so it stays shown even on a sub-flag run).
 */
export function seedFileTask(
  adapter: ORMAdapter,
  isConfigured: boolean,
): DbTask {
  return {
    name: "seed-file",
    guard: () => "run",
    async apply(detection, { ctx, reporter }) {
      if (isConfigured && !ctx.force && detection.hasSeed) {
        recordOperation(ctx, {
          type: "skip",
          description: "Seed file already exists",
        });
        return { status: "verified", messages: [] };
      }

      reporter.note("Creating seed file...");
      const content = await adapter.getSeedTemplate(ctx);
      await writeTrackedFile(ctx, detection.seedPath, content);
      return { status: "applied", messages: [] };
    },
  };
}

/** Add ORM scripts to package.json (idempotent). `announce` gates the verbose note. */
export function scriptsTask(adapter: ORMAdapter, announce: boolean): DbTask {
  return {
    name: "scripts",
    guard: () => "run",
    async apply(_detection, { ctx, reporter }) {
      if (announce) reporter.note("Adding scripts to package.json...");
      await adapter.addScripts(ctx);
      return { status: "applied", messages: [] };
    },
  };
}

// Migration runner — uses merge engine

import path from "node:path";
import { terminal } from "../terminal";
import { select, isCancel } from "@clack/prompts";
import type { ProjectContext } from "../context/types";
import { recordOperation } from "../context/builder";
import { type MigrationRegistry } from "./registry";
import { loadState, recordMigration } from "./state";
import { mergeTS, mergePrisma, applyPatches, showDiff } from "../merge";
import { extractBlocks } from "../merge/extractor";
import { parsePrismaBlocks } from "../merge/prisma/parser";
import { getFs } from "../../utils/fs";
import { CliError, UserCancelledError } from "../errors";
import type { Migration, MigrationResult } from "./types";

export async function runMigrations(
  registry: MigrationRegistry,
  context: ProjectContext,
): Promise<MigrationResult> {
  const result: MigrationResult = { applied: [], skipped: [], failed: [] };
  const appliedRecords = await loadState(context);
  const appliedIds = new Set(
    appliedRecords.filter((r) => r.status === "applied").map((r) => r.id),
  );

  const framework = context.framework?.name ?? "unknown";
  const migrations = registry.getForFramework(framework);

  const pending = migrations.filter((m) => !appliedIds.has(m.id));

  if (pending.length === 0) {
    terminal.success("All migrations are up to date");
    return result;
  }

  terminal.info(`Found ${pending.length} pending migration(s)`);

  for (const migration of pending) {
    terminal.verbose(`${migration.id}: ${migration.description}`);

    const isNeeded = await migration.isNeeded(context);

    if (!isNeeded) {
      terminal.verbose("Not needed; skipping");
      result.skipped.push(migration.id);
      await recordMigration(context, {
        id: migration.id,
        appliedAt: new Date().toISOString(),
        status: "skipped",
      });
      continue;
    }

    // Prompt user
    const action = await promptMigration(migration, context);

    if (action === "skip") {
      terminal.verbose("Migration skipped");
      result.skipped.push(migration.id);
      await recordMigration(context, {
        id: migration.id,
        appliedAt: new Date().toISOString(),
        status: "skipped",
      });
      continue;
    }

    // Apply migration
    try {
      await applyMigration(migration, context, action);
      result.applied.push(migration.id);
      await recordMigration(context, {
        id: migration.id,
        appliedAt: new Date().toISOString(),
        status: "applied",
      });
      terminal.success(`${migration.id} applied`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result.failed.push({ id: migration.id, error: message });
      terminal.error(error, {
        title: `Migration ${migration.id} failed`,
        reason: message,
        fix: "Resolve the migration conflict and run dxg migrate again",
      });
      await recordMigration(context, {
        id: migration.id,
        appliedAt: new Date().toISOString(),
        status: "failed",
      });
    }
  }

  return result;
}

async function promptMigration(
  migration: Migration,
  context: ProjectContext,
): Promise<"merge" | "skip"> {
  if (context.force) return "merge";
  if (context.yes) return "merge";

  if (context.noInteractive) {
    throw new CliError(
      `Migration "${migration.description}" needs confirmation.\n` +
        "  Re-run with --yes to apply pending migrations automatically.",
      { code: "CONFIRMATION_REQUIRED" },
    );
  }

  const options: { value: "merge" | "skip" | "diff"; label: string }[] = [
    { value: "merge", label: "Apply migration" },
    { value: "skip", label: "Skip" },
    { value: "diff", label: "Show changes" },
  ];

  const result = await select<"merge" | "skip" | "diff">({
    message: `Apply "${migration.description}"?`,
    options,
  });

  if (isCancel(result)) throw new UserCancelledError();

  if (result === "diff") {
    await showMigrationDiff(migration, context);
    return promptMigration(migration, context);
  }

  return result;
}

async function showMigrationDiff(
  migration: Migration,
  context: ProjectContext,
): Promise<void> {
  const fs = await getFs();

  for (const file of migration.files) {
    const filePath = path.join(context.rootPath, file.path);
    const existing = (await fs.pathExists(filePath))
      ? await fs.readFile(filePath, "utf-8")
      : "(file does not exist)";

    terminal.section(file.path);

    if (file.patches && file.patches.length > 0) {
      for (const patch of file.patches) {
        const existingBlock =
          getBlockForDiff(existing, patch.type, patch.name, file.path) ??
          "(block not found)";

        if (patch.removeFields && patch.removeFields.length > 0) {
          terminal.verbose(
            `Removing fields from ${patch.type} ${patch.name}: ${patch.removeFields.join(", ")}`,
          );
          // Show the fields being removed
          for (const field of patch.removeFields) {
            const fieldLine = existingBlock
              .split("\n")
              .find((l) => l.trim().startsWith(field));
            if (fieldLine) {
              showDiff(fieldLine, "");
            }
          }
        } else if (patch.template) {
          terminal.verbose(`Replacing ${patch.type} ${patch.name}:`);
          showDiff(existingBlock, patch.template);
        }
      }
    }
  }
}

function getBlockForDiff(
  content: string,
  type: string,
  name: string,
  filePath: string,
): string | null {
  if (filePath.endsWith(".prisma")) {
    const blocks = parsePrismaBlocks(content);
    return (
      blocks.find((block) => block.kind === type && block.name === name)?.raw ??
      null
    );
  }

  const blocks = extractBlocks(content);
  return (
    blocks.find((block) => block.kind === type && block.name === name)?.raw ??
    null
  );
}

async function applyMigration(
  migration: Migration,
  context: ProjectContext,
  action: "merge" | "replace",
): Promise<void> {
  const fs = await getFs();

  for (const file of migration.files) {
    const filePath = path.join(context.rootPath, file.path);

    if (context.mode === "dry-run") {
      recordOperation(context, {
        type: "modify",
        description: `Would merge ${file.path}`,
        filePath: file.path,
      });
      continue;
    }

    // If patches are provided, apply them directly
    if (file.patches && file.patches.length > 0) {
      const existingContent = await fs.readFile(filePath, "utf-8");
      const isPrisma = file.path.endsWith(".prisma");
      const result = applyPatches(
        existingContent,
        file.patches,
        isPrisma ? "prisma" : "ts",
      );
      await fs.writeFile(filePath, result, "utf-8");
      recordOperation(context, {
        type: "modify",
        description: `Patched ${file.path}`,
        filePath: file.path,
      });
      continue;
    }

    // Fallback to full template merge/replace
    if (!file.template) continue;

    if (!(await fs.pathExists(filePath))) {
      await fs.ensureDir(path.dirname(filePath));
      await fs.writeFile(filePath, file.template.trimStart(), "utf-8");
      recordOperation(context, {
        type: "create",
        description: `Created ${file.path}`,
        filePath: file.path,
      });
      continue;
    }

    if (action === "replace") {
      await fs.writeFile(filePath, file.template.trimStart(), "utf-8");
      recordOperation(context, {
        type: "modify",
        description: `Replaced ${file.path}`,
        filePath: file.path,
      });
      continue;
    }

    const existingContent = await fs.readFile(filePath, "utf-8");
    const isPrisma = file.path.endsWith(".prisma");
    const mergeResult = isPrisma
      ? mergePrisma(file.template, existingContent, "existing")
      : mergeTS(file.template, existingContent, "existing");

    await fs.writeFile(filePath, mergeResult.output, "utf-8");
    recordOperation(context, {
      type: "modify",
      description: `Merged ${file.path}`,
      filePath: file.path,
    });
  }
}

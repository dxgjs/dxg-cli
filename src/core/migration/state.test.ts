import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "../context/builder";
import { defaultConfig } from "../../config/defaults";
import type { ProjectContext } from "../context/types";
import type { MigrationRecord } from "./types";
import { getFs } from "../../utils/fs";
import { loadState, recordMigration, saveState } from "./state";

const STATE_FILE = ".dxg-migrations.json";
const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

async function tempRoot(): Promise<string> {
  const fs = await getFs();
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-mig-"));
  created.push(rootPath);
  return rootPath;
}

function contextFor(
  rootPath: string,
  mode: "live" | "dry-run" = "live",
): ProjectContext {
  return createBaseContext({ config: defaultConfig, rootPath, mode });
}

function record(id: string, status: MigrationRecord["status"] = "applied"): MigrationRecord {
  return { id, appliedAt: "2026-01-01T00:00:00.000Z", status };
}

describe("migration state", () => {
  it("returns an empty list when no state file exists", async () => {
    const rootPath = await tempRoot();
    expect(await loadState(contextFor(rootPath))).toEqual([]);
  });

  it("round-trips records through save and load", async () => {
    const rootPath = await tempRoot();
    const context = contextFor(rootPath);
    const records = [record("a"), record("b", "skipped")];

    await saveState(context, records);

    expect(await loadState(context)).toEqual(records);
  });

  it("does not write the state file in dry-run mode", async () => {
    const rootPath = await tempRoot();
    const fs = await getFs();

    await saveState(contextFor(rootPath, "dry-run"), [record("a")]);

    expect(await fs.pathExists(path.join(rootPath, STATE_FILE))).toBe(false);
  });

  it("returns an empty list when the state file is corrupt", async () => {
    const rootPath = await tempRoot();
    const fs = await getFs();
    await fs.writeFile(path.join(rootPath, STATE_FILE), "{ not json", "utf-8");

    expect(await loadState(contextFor(rootPath))).toEqual([]);
  });

  it("recordMigration appends a new record", async () => {
    const rootPath = await tempRoot();
    const context = contextFor(rootPath);

    await recordMigration(context, record("first"));
    await recordMigration(context, record("second"));

    const state = await loadState(context);
    expect(state.map((r) => r.id)).toEqual(["first", "second"]);
  });

  it("recordMigration replaces an existing record with the same id (upsert)", async () => {
    const rootPath = await tempRoot();
    const context = contextFor(rootPath);

    await recordMigration(context, record("m", "failed"));
    await recordMigration(context, record("m", "applied"));

    const state = await loadState(context);
    expect(state).toHaveLength(1);
    expect(state[0].status).toBe("applied");
  });
});

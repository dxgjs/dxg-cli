// Migration state management

import path from "node:path";
import type { ProjectContext } from "../context/types";
import { getFs } from "../../utils/fs";
import type { MigrationRecord } from "./types";

const STATE_FILE = ".dxg-migrations.json";

export async function loadState(
  context: ProjectContext,
): Promise<MigrationRecord[]> {
  const fs = await getFs();
  const statePath = path.join(context.rootPath, STATE_FILE);

  if (!(await fs.pathExists(statePath))) return [];

  try {
    return await fs.readJson(statePath);
  } catch {
    return [];
  }
}

export async function saveState(
  context: ProjectContext,
  records: MigrationRecord[],
): Promise<void> {
  const fs = await getFs();
  const statePath = path.join(context.rootPath, STATE_FILE);

  if (context.mode === "dry-run") return;

  await fs.writeJson(statePath, records, { spaces: 2 });
}

export async function recordMigration(
  context: ProjectContext,
  record: MigrationRecord,
): Promise<void> {
  const state = await loadState(context);
  const filtered = state.filter((r) => r.id !== record.id);
  filtered.push(record);
  await saveState(context, filtered);
}

// Migration registry

import type { Migration } from "./types";

export class MigrationRegistry {
  private migrations = new Map<string, Migration>();

  register(migration: Migration): void {
    if (this.migrations.has(migration.id)) {
      throw new Error(`Migration already registered: ${migration.id}`);
    }
    this.migrations.set(migration.id, migration);
  }

  getAll(): Migration[] {
    return Array.from(this.migrations.values());
  }

  getForFramework(framework: string): Migration[] {
    return this.getAll().filter(
      (m) => !m.framework || m.framework === framework,
    );
  }

  get(id: string): Migration | undefined {
    return this.migrations.get(id);
  }
}

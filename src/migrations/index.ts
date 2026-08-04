// Migration registry initialization

import { MigrationRegistry } from "../core/migration/registry";
import { prismaV7Migration } from "./2026-07-prisma-v7";

export function createMigrationRegistry(): MigrationRegistry {
  const registry = new MigrationRegistry();
  registry.register(prismaV7Migration);
  return registry;
}

import type { DatabaseProvider } from "../../../types";
import type { PrismaProviderTemplate } from "../interfaces";
import { cockroachdbProvider } from "./cockroachdb";
import { mongodbProvider } from "./mongodb";
import { mysqlProvider } from "./mysql";
import { planetscaleProvider } from "./planetscale";
import { prismaPostgresProvider } from "./prisma-postgres";
import { sqliteProvider } from "./sqlite";
import { sqlserverProvider } from "./sqlserver";

const providers: Record<DatabaseProvider, PrismaProviderTemplate> = {
  postgresql: prismaPostgresProvider,
  mysql: mysqlProvider,
  sqlite: sqliteProvider,
  sqlserver: sqlserverProvider,
  mongodb: mongodbProvider,
  cockroachdb: cockroachdbProvider,
  planetscale: planetscaleProvider,
};

export function getPrismaProvider(
  provider: DatabaseProvider,
): PrismaProviderTemplate {
  return providers[provider] ?? prismaPostgresProvider;
}

export function getPrismaProviderDependencies(provider: DatabaseProvider): {
  dependencies: { name: string; version?: string }[];
  devDependencies: { name: string; version?: string }[];
} {
  const definition = getPrismaProvider(provider);
  return {
    dependencies: definition.dependencies,
    devDependencies: definition.devDependencies,
  };
}

// Database generator types

export type DatabaseProvider =
  | "postgresql"
  | "mysql"
  | "sqlite"
  | "sqlserver"
  | "mongodb"
  | "cockroachdb"
  | "planetscale";

export type ORMProvider = "prisma" | "drizzle";

export interface DatabaseGeneratorOptions {
  /** ORM provider (default: prisma) */
  orm?: ORMProvider;
  /** Database provider (default: postgresql) */
  provider?: DatabaseProvider;
  /** Generate seed file and config (default: false) */
  seed?: boolean;
}

export interface DatabaseDetectionResult {
  hasSchema: boolean;
  hasConfig: boolean;
  hasClient: boolean;
  hasSeed: boolean;
  hasSeedScript: boolean;
  hasProviderDeps: boolean;
  hasTsx: boolean;
  configured: boolean;
  schemaPath: string;
  clientPath: string;
  seedPath: string;
  schemaContent?: string;
  currentProvider?: DatabaseProvider;
}

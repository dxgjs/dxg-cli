// Prisma provider interfaces

import type { DatabaseProvider } from "../../types";

export interface PackageDefinition {
  name: string;
  version?: string;
}

export interface GenerateContext {
  databaseUrlEnvVar?: string;
  outputPath?: string;
  useDotenv?: boolean;
  runtime?: "node" | "bun";
  /** Import alias for lib directory (e.g. "@/lib") */
  libAlias?: string;
}

export interface PrismaProviderTemplate {
  provider: DatabaseProvider;
  usesDriverAdapter: boolean;
  dependencies: PackageDefinition[];
  devDependencies: PackageDefinition[];
  /** Template file name to load from templates/database/ */
  templateName: string;
  /** Allows choosing a different template based on context (e.g. sqlite vs sqlite-bun) */
  getTemplateName?(context: GenerateContext): string;
  caveat(): string | null;
}

// Drizzle ORM adapter — placeholder

import type { ProjectContext } from "../../../../core/context/types";
import type { ORMAdapter } from "../types";
import type { DatabaseDetectionResult, DatabaseProvider } from "../../types";
import type { StepReporter } from "../../../../core/pipeline/reporter";

export const drizzleAdapter: ORMAdapter = {
  name: "drizzle",
  usesDriverAdapter: false,

  getDependencies(_provider: DatabaseProvider) {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async detect(_context: ProjectContext): Promise<DatabaseDetectionResult> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async install(
    _context: ProjectContext,
    _provider: DatabaseProvider,
    _reporter: StepReporter,
  ): Promise<void> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async initialize(
    _context: ProjectContext,
    _provider: DatabaseProvider,
    _reporter: StepReporter,
  ): Promise<void> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async validateSchema(
    _context: ProjectContext,
    _provider: DatabaseProvider,
    _schemaPath: string,
    _reporter: StepReporter,
  ): Promise<string | null> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async generateClient(
    _context: ProjectContext,
    _provider: DatabaseProvider,
    _reporter: StepReporter,
  ): Promise<void> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  getSeedTemplate(): string {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  async addScripts(_context: ProjectContext): Promise<void> {
    throw new Error("Drizzle ORM is not yet supported.");
  },

  caveat(_provider: DatabaseProvider): string | null {
    return null;
  },
};

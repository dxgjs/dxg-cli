// ORM abstraction types

import type { ProjectContext } from "../../../core/context/types";
import type { DatabaseDetectionResult, DatabaseProvider } from "../types";
import type { StepReporter } from "../../../core/pipeline/reporter";

export interface ORMAdapter {
  /** ORM name */
  readonly name: string;

  /** Whether this ORM uses a driver adapter */
  readonly usesDriverAdapter: boolean;

  /** Dependencies to install */
  getDependencies(
    provider: DatabaseProvider,
  ): { name: string; version?: string; dev?: boolean }[];

  /** Detect ORM state in project */
  detect(context: ProjectContext): Promise<DatabaseDetectionResult>;

  /** Install dependencies */
  install(
    context: ProjectContext,
    provider: DatabaseProvider,
    reporter: StepReporter,
  ): Promise<void>;

  /** Initialize ORM in project */
  initialize(
    context: ProjectContext,
    provider: DatabaseProvider,
    reporter: StepReporter,
  ): Promise<void>;

  /** Validate and repair schema */
  validateSchema(
    context: ProjectContext,
    provider: DatabaseProvider,
    schemaPath: string,
    reporter: StepReporter,
  ): Promise<string | null>;

  /** Generate client for a specific provider */
  generateClient(
    context: ProjectContext,
    provider: DatabaseProvider,
    reporter: StepReporter,
  ): Promise<void>;

  /** Get seed template */
  getSeedTemplate(context: ProjectContext): string | Promise<string>;

  /** Add scripts to package.json */
  addScripts(context: ProjectContext): Promise<void>;

  /** Caveat/warning to display to the user for this provider (null if none) */
  caveat(provider: DatabaseProvider): string | null;
}

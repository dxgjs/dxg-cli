// DXG Developer Toolkit — Public API
// Exports all public types and utilities for programmatic usage

// ─── Configuration ──────────────────────────────────────
export { loadConfig } from "./config/loader";
export { dxgConfigSchema } from "./config/schema";
export { defaultConfig } from "./config/defaults";
export { defineConfig } from "./config/define-config";
export type {
  DxgConfig,
  DxgPaths,
  TailwindGeneratorConfig,
  DatabaseGeneratorConfig,
  AuthGeneratorConfig,
  UiGeneratorConfig,
} from "./config/types";
export type { ValidatedDxgConfig } from "./config/schema";

// ─── Core — Context ─────────────────────────────────────
export { createBaseContext, recordOperation } from "./core/context/builder";
export type {
  ProjectContext,
  FrameworkInfo,
  PackageManagerInfo,
  PipelineOperation,
} from "./core/context/types";

// ─── Core — Pipeline ────────────────────────────────────
export { runPipeline } from "./core/pipeline/runner";
export type { Pipeline, PipelineStep } from "./core/pipeline/types";

// ─── Core — Terminal ─────────────────────────────────────
export { terminal, Terminal, terminalSymbols } from "./core/terminal";
export type {
  TerminalOptions,
  TerminalSpinner,
  TerminalErrorDetails,
  TerminalWriter,
} from "./core/terminal";

// ─── Core — Migration ───────────────────────────────────
export { MigrationRegistry } from "./core/migration/registry";
export { runMigrations } from "./core/migration/runner";
export type {
  Migration,
  MigrationRecord,
  MigrationResult,
} from "./core/migration/types";

// ─── Core — Path Resolver ──
export { resolvePaths } from "./core/path-resolver";
export type { ResolvedPaths } from "./core/path-resolver";

// ─── Core — Analyzer ──
export { analyzeProject } from "./core/analyzer/project-analyzer";
export type {
  ProjectAnalysis,
  FrameworkAnalysis,
  LanguageAnalysis,
  PackageManagerAnalysis,
  TailwindAnalysis,
  UIAnalysis,
  DatabaseAnalysis,
  AuthAnalysis,
  StructureAnalysis,
} from "./core/analyzer/types";

// ─── Core — Planner ──
export { buildPlan } from "./core/planner/plan-builder";
export type { ProjectPlan, DxgIntent } from "./core/planner/types";

// ─── Core — Template Engine ─────────────────────────────
export { TemplateEngine } from "./core/templates/template-engine";
export type {
  Template,
  TemplateVariables,
} from "./core/templates/template-engine";

// ─── Merge Engine ───────────────────────────────────────
export type {
  MergePolicy,
  MergeDiff,
  MergeAction,
  MergeResult,
} from "./core/merge/types";
export { promptMerge, showDiff } from "./core/merge";

// ─── Services ───────────────────────────────────────────
export { PackageManagerService } from "./services/package-manager/package-manager-service";
export type { PackageManager } from "./services/package-manager/types";

// ─── Detection ──────────────────────────────────────────
export { NextJsDetector } from "./detectors/framework/nextjs-detector";
export { LanguageDetector } from "./detectors/language-detector";
export type { Detector } from "./detectors/types";
export type { FrameworkDetector } from "./detectors/framework/types";

// ─── Generators — Auth ──────────────────────────────────
export { BetterAuthGenerator } from "./generators/auth/better-auth-generator";

// ─── Generators — Database ──────────────────────────────
export { DatabaseGenerator } from "./generators/database/database-generator";
export type {
  DatabaseGeneratorOptions,
  DatabaseProvider,
  ORMProvider,
} from "./generators/database/types";

// ─── Generators — Tailwind ──────────────────────────────
export { TailwindGenerator } from "./generators/tailwind/tailwind-generator";
export type {
  TailwindGeneratorOptions,
  TailwindVersion,
} from "./generators/tailwind/types";

// ─── Generators — UI ────────────────────────────────────
export { UiGenerator } from "./generators/ui/ui-generator";
export {
  detectTailwind,
  detectShadcn,
  detectPrisma,
  detectBetterAuth,
  type TailwindDetectionResult,
  type ShadcnDetectionResult,
  type BetterAuthDetectionResult,
} from "./detectors/features";

// ─── Installers ─────────────────────────────────────────
export { installDependencies } from "./installers/dependency-installer";
export type { Dependency, InstallResult } from "./installers/types";

// ─── Transformers ───────────────────────────────────────
export { TypeScriptTransformer } from "./transformers/typescript/typescript-transformer";
export { SwcTransformer } from "./transformers/javascript/swc-transformer";
export {
  runTransformations,
  getTypeScriptTransformer,
  getSwcTransformer,
} from "./transformers/transformation-pipeline";
export type {
  Transformer,
  TransformResult,
  TransformTarget,
  ImportToAdd,
  ConfigPropertyUpdate,
} from "./transformers/types";
export type { TypeScriptTransformOptions } from "./transformers/typescript/typescript-transformer";
export type { SwcTransformOptions } from "./transformers/javascript/swc-transformer";
export type {
  TransformationJob,
  TransformationReport,
} from "./transformers/transformation-pipeline";

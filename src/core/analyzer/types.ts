// Project analysis types
// Unified view of project state — consumed by PlanBuilder and Doctor

export interface ProjectAnalysis {
  framework: FrameworkAnalysis;
  language: LanguageAnalysis;
  packageManager: PackageManagerAnalysis;
  tailwind: TailwindAnalysis;
  ui: UIAnalysis;
  database: DatabaseAnalysis;
  auth: AuthAnalysis;
  structure: StructureAnalysis;
}

export interface FrameworkAnalysis {
  detected: boolean;
  name: "next" | null;
  version?: string;
  srcDir: string;
  isTypeScript: boolean;
  router: "app" | "pages" | "unknown";
  configFiles: string[];
}

export interface LanguageAnalysis {
  type: "typescript" | "javascript";
}

export interface PackageManagerAnalysis {
  name: "npm" | "pnpm" | "yarn" | "bun";
}

export interface TailwindAnalysis {
  configured: boolean;
  version: "v3" | "v4" | null;
  hasPostCSS: boolean;
  globalCssFile: string | null;
}

export interface UIAnalysis {
  configured: boolean;
  provider: "shadcn" | null;
  components: string[];
}

export interface DatabaseAnalysis {
  configured: boolean;
  orm: "prisma" | "drizzle" | null;
  provider: string | null;
  hasSchema: boolean;
  hasClient: boolean;
}

export interface AuthAnalysis {
  configured: boolean;
  provider: "better-auth" | null;
  hasAuthConfig: boolean;
  hasAuthClient: boolean;
  hasApiRoute: boolean;
}

export interface StructureAnalysis {
  hasSrcDir: boolean;
  appDir: string;
  libDir: string;
  componentsDir: string;
  globalCssPath: string;
}

// Configuration type definitions for DXG CLI
// Validated at runtime using Zod schemas

import type {
  DatabaseProvider,
  ORMProvider,
} from "../generators/database/types";
import type { TailwindVersion } from "../generators/tailwind/types";

export interface DxgConfig {
  /** Filesystem paths and import aliases for generated files */
  paths?: DxgPaths;

  /** Generator-specific configuration */
  generators?: {
    tailwind?: TailwindGeneratorConfig;
    database?: DatabaseGeneratorConfig;
    auth?: AuthGeneratorConfig;
  };
}

export interface DxgPaths {
  /** Root source directory (defaults to "." or "src" if detected) */
  root?: string;
  /** @/lib alias (defaults to "@/lib") */
  lib?: string;
  /** @/components alias (defaults to "@/components") */
  components?: string;
  /** @/hooks alias (defaults to "@/hooks") */
  hooks?: string;
  /** globals.css path (defaults to "app/globals.css") */
  globalCss?: string;
}

export interface TailwindGeneratorConfig {
  /** Tailwind CSS version (defaults to "v4") */
  version?: TailwindVersion;
}

export interface DatabaseGeneratorConfig {
  /** ORM provider (defaults to "prisma") */
  orm?: ORMProvider;
  /** Database type (defaults to "postgresql") */
  provider?: DatabaseProvider;
  /** Generate seed file (defaults to false) */
  seed?: boolean;
}

export interface AuthGeneratorConfig {
  /** Auth provider (defaults to "better-auth") */
  provider?: "better-auth";
  /** ORM for session/user storage (defaults to "prisma") */
  orm?: ORMProvider;
  /** Generate example pages (defaults to false) */
  examplePages?: boolean;
  /** Generate route protection (proxy/middleware + route scanner, defaults to false) */
  routeProtection?: boolean;
}

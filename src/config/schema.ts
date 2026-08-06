// Zod validation schemas for DXG configuration

import { z } from "zod";

const pathsSchema = z.object({
  root: z.string().optional(),
  lib: z.string().optional(),
  components: z.string().optional(),
  hooks: z.string().optional(),
  globalCss: z.string().optional(),
});

const tailwindGeneratorConfigSchema = z.object({
  version: z.enum(["v3", "v4"]).optional(),
});

const databaseGeneratorConfigSchema = z.object({
  orm: z.enum(["prisma", "drizzle"]).optional(),
  provider: z
    .enum([
      "postgresql",
      "mysql",
      "sqlite",
      "sqlserver",
      "mongodb",
      "cockroachdb",
      "planetscale",
    ])
    .optional(),
  seed: z.boolean().optional(),
});

const authGeneratorConfigSchema = z.object({
  provider: z.enum(["better-auth"]).optional(),
  orm: z.enum(["prisma", "drizzle"]).optional(),
  examplePages: z.boolean().optional(),
  routeProtection: z.boolean().optional(),
});

const uiGeneratorConfigSchema = z.object({
  theme: z
    .enum(["default", "neutral", "zinc", "stone", "slate", "gray"])
    .optional(),
  components: z.array(z.string()).optional(),
});

const generatorsConfigSchema = z.object({
  tailwind: tailwindGeneratorConfigSchema.optional(),
  database: databaseGeneratorConfigSchema.optional(),
  auth: authGeneratorConfigSchema.optional(),
  ui: uiGeneratorConfigSchema.optional(),
});

export const dxgConfigSchema = z.object({
  framework: z.enum(["next", "auto"]).optional(),
  language: z.enum(["typescript", "javascript", "auto"]).optional(),
  packageManager: z.enum(["npm", "pnpm", "yarn", "bun", "auto"]).optional(),
  paths: pathsSchema.optional(),
  generators: generatorsConfigSchema.optional(),
  telemetry: z.boolean().optional(),
});

export type ValidatedDxgConfig = z.infer<typeof dxgConfigSchema>;

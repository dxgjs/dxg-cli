// Default configuration values
// Merged with user config via deepmerge

import type { DxgConfig } from "./types";

export const defaultConfig: DxgConfig = {
  framework: "auto",
  language: "auto",
  packageManager: "auto",
  generators: {
    tailwind: {
      version: "v4",
    },
    database: {
      orm: "prisma",
      provider: "postgresql",
      seed: false,
    },
    auth: {
      provider: "better-auth",
      orm: "prisma",
      examplePages: false,
    },
    ui: {
      theme: "default",
      components: [],
    },
  },
  telemetry: false,
};

// Default configuration values
// Merged with user config via deepmerge

import type { DxgConfig } from "./types";

export const defaultConfig: DxgConfig = {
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
  },
};

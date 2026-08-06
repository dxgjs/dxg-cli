// PlanetScale provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/planetscale

import type { PrismaProviderTemplate } from "../interfaces";

export const planetscaleProvider: PrismaProviderTemplate = {
  provider: "planetscale",
  usesDriverAdapter: true,
  templateName: "planetscale.ts.tpl",

  dependencies: [
    { name: "@prisma/client" },
    { name: "@prisma/adapter-planetscale" },
    { name: "dotenv" },
  ],

  devDependencies: [{ name: "prisma" }, { name: "@types/node" }],

  caveat(): string | null {
    return 'PlanetScale does not support foreign key constraints. Ensure your schema.prisma datasource block includes `relationMode = "prisma"`.';
  },
};

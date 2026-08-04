// Prisma Postgres provider
// Default method — https://www.prisma.io/docs/prisma-orm/add-to-existing-project/prisma-postgres

import type { PrismaProviderTemplate } from "../interfaces";

export const prismaPostgresProvider: PrismaProviderTemplate = {
  provider: "postgresql",
  usesDriverAdapter: true,
  templateName: "prisma-postgres.ts.tpl",

  dependencies: [
    { name: "@prisma/client" },
    { name: "@prisma/adapter-pg" },
    { name: "pg" },
    { name: "dotenv" },
  ],

  devDependencies: [
    { name: "prisma" },
    { name: "@types/node" },
    { name: "@types/pg" },
  ],

  caveat(): null {
    return null;
  },
};

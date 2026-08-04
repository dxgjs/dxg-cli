// PostgreSQL provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/postgresql
// Same adapter as Prisma Postgres (@prisma/adapter-pg / PrismaPg)

import type { PrismaProviderTemplate } from "../interfaces";

export const postgresqlProvider: PrismaProviderTemplate = {
  provider: "postgresql",
  usesDriverAdapter: true,
  templateName: "postgresql.ts.tpl",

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

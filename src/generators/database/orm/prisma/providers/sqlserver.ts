// SQL Server provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/sql-server

import type { PrismaProviderTemplate } from "../interfaces";

export const sqlserverProvider: PrismaProviderTemplate = {
  provider: "sqlserver",
  usesDriverAdapter: true,
  templateName: "sqlserver.ts.tpl",

  dependencies: [
    { name: "@prisma/client" },
    { name: "@prisma/adapter-mssql" },
    { name: "mssql" },
    { name: "dotenv" },
  ],

  devDependencies: [
    { name: "prisma" },
    { name: "@types/node" },
    { name: "@types/mssql" },
  ],

  caveat(): null {
    return null;
  },
};

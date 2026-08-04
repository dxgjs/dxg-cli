// MySQL provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/mysql
// Uses PrismaMariaDb adapter — connectionString is NOT supported.
// See: https://github.com/prisma/prisma/issues/28786

import type { PrismaProviderTemplate } from "../interfaces";

export const mysqlProvider: PrismaProviderTemplate = {
  provider: "mysql",
  usesDriverAdapter: true,
  templateName: "mysql.ts.tpl",

  dependencies: [
    { name: "@prisma/client" },
    { name: "@prisma/adapter-mariadb" },
    { name: "mariadb" },
    { name: "dotenv" },
  ],

  devDependencies: [{ name: "prisma" }, { name: "@types/node" }],

  caveat(): null {
    return null;
  },
};

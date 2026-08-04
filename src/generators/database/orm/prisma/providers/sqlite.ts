// SQLite provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/sqlite

import type { PrismaProviderTemplate, GenerateContext } from "../interfaces";

export const sqliteProvider: PrismaProviderTemplate = {
  provider: "sqlite",
  usesDriverAdapter: true,
  templateName: "sqlite.ts.tpl",

  getTemplateName(context: GenerateContext): string {
    return context.runtime === "bun" ? "sqlite-bun.ts.tpl" : "sqlite.ts.tpl";
  },

  dependencies: [
    { name: "@prisma/client" },
    { name: "@prisma/adapter-better-sqlite3" },
    { name: "dotenv" },
  ],

  devDependencies: [
    { name: "prisma" },
    { name: "@types/node" },
    { name: "@types/better-sqlite3" },
  ],

  caveat(): string | null {
    return "On Bun runtime, better-sqlite3 is not supported. Using @prisma/adapter-libsql instead.";
  },
};

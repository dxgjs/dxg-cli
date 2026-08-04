// MongoDB provider
// https://www.prisma.io/docs/prisma-orm/add-to-existing-project/mongodb
// WARNING: MongoDB is not supported by Prisma ORM v7.
// Dependencies must be pinned to v6.x (latest stable v6).
// No driver adapter exists for MongoDB.

import type { PrismaProviderTemplate } from "../interfaces";

export const mongodbProvider: PrismaProviderTemplate = {
  provider: "mongodb",
  usesDriverAdapter: false,
  templateName: "mongodb.ts.tpl",

  dependencies: [
    { name: "@prisma/client", version: "6.19.0" },
    { name: "dotenv" },
  ],

  devDependencies: [
    { name: "prisma", version: "6.19.0" },
    { name: "@types/node" },
  ],

  caveat(): string | null {
    return "MongoDB is not yet supported by Prisma ORM v7. Dependencies `prisma` and `@prisma/client` are pinned to v6.19.x (latest stable v6). Do not upgrade to v7 until MongoDB support is officially announced by Prisma.";
  },
};

import type { ProjectContext } from "../core/context/types";
import type { Migration } from "../core/migration/types";
import { parsePrismaBlocks } from "../core/merge/prisma/parser";
import { getFs } from "../utils/fs";

export const prismaV7Migration: Migration = {
  id: "2026-07-prisma-v7",
  description: "Migrate Prisma schema to v7 (remove url from datasource)",
  framework: null,

  files: [
    {
      path: "prisma/schema.prisma",
      strategy: "merge",
      patches: [
        {
          type: "datasource",
          name: "db",
          removeFields: ["url"],
        },
      ],
    },
  ],

  async isNeeded(context: ProjectContext): Promise<boolean> {
    const fs = await getFs();
    const path = await import("node:path");
    const schemaPath = path.join(context.rootPath, "prisma", "schema.prisma");

    if (!(await fs.pathExists(schemaPath))) return false;

    const content = await fs.readFile(schemaPath, "utf-8");
    const blocks = parsePrismaBlocks(content);
    const datasource = blocks.find(
      (block) => block.kind === "datasource" && block.name === "db",
    );

    return (
      datasource?.fields?.some(
        (field) =>
          field.name === "url" &&
          (field.raw.includes("DATABASE_URL") || field.raw.includes("file:")),
      ) ?? false
    );
  },
};

import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "../../core/context/builder";
import { defaultConfig } from "../../config/defaults";
import { getFs } from "../../utils/fs";
import { detectPrisma } from "./prisma-detector";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

async function project(files: Record<string, string>): Promise<string> {
  const fs = await getFs();
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-prisma-"));
  created.push(rootPath);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(rootPath, rel);
    await fs.ensureDir(path.dirname(full));
    await fs.writeFile(full, content, "utf-8");
  }
  return rootPath;
}

describe("detectPrisma", () => {
  it("reports not configured on an empty project", async () => {
    const rootPath = await project({ "package.json": "{}" });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectPrisma(context);

    expect(result.hasSchema).toBe(false);
    expect(result.hasConfig).toBe(false);
    expect(result.isConfigured).toBe(false);
  });

  it("detects the datasource provider from schema.prisma", async () => {
    const rootPath = await project({
      "package.json": "{}",
      "prisma/schema.prisma": [
        "datasource db {",
        '  provider = "postgresql"',
        '  url      = env("DATABASE_URL")',
        "}",
      ].join("\n"),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectPrisma(context);

    expect(result.hasSchema).toBe(true);
    expect(result.currentProvider).toBe("postgresql");
  });

  it("requires schema + client + provider deps to be fully configured", async () => {
    // Schema present and a provider deps satisfied, but no generated client
    // → still not "configured".
    const rootPath = await project({
      "package.json": JSON.stringify({
        dependencies: { "@prisma/client": "6.0.0", prisma: "6.0.0" },
      }),
      "prisma/schema.prisma": [
        "datasource db {",
        '  provider = "sqlite"',
        '  url      = env("DATABASE_URL")',
        "}",
      ].join("\n"),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectPrisma(context);

    expect(result.currentProvider).toBe("sqlite");
    expect(result.hasClient).toBe(false);
    expect(result.isConfigured).toBe(false);
  });

  it("ignores an unknown provider value", async () => {
    const rootPath = await project({
      "package.json": "{}",
      "prisma/schema.prisma": [
        "datasource db {",
        '  provider = "not-a-real-db"',
        "}",
      ].join("\n"),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectPrisma(context);

    expect(result.currentProvider).toBeUndefined();
  });
});

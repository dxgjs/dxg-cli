import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "../core/context/builder";
import { defaultConfig } from "../config/defaults";
import type { ProjectContext } from "../core/context/types";
import { getFs } from "../utils/fs";
import { LanguageDetector } from "./language-detector";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

async function project(files: string[] = []): Promise<string> {
  const fs = await getFs();
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-lang-"));
  created.push(rootPath);
  for (const f of files) {
    await fs.ensureDir(path.dirname(path.join(rootPath, f)));
    await fs.writeFile(path.join(rootPath, f), "", "utf-8");
  }
  return rootPath;
}

function contextFor(rootPath: string): ProjectContext {
  return createBaseContext({ config: defaultConfig, rootPath });
}

describe("LanguageDetector", () => {
  const detector = new LanguageDetector();

  it("detects TypeScript from a tsconfig.json", async () => {
    const rootPath = await project(["tsconfig.json"]);
    expect(await detector.detect(contextFor(rootPath))).toBe("typescript");
  });

  it("detects TypeScript from source .ts/.tsx files", async () => {
    const rootPath = await project(["app/page.tsx"]);
    expect(await detector.detect(contextFor(rootPath))).toBe("typescript");
  });

  it("ignores *.config.ts so tooling does not misflag a JS project", async () => {
    // A JS project that merely has prisma.config.ts / next.config.ts must
    // still be detected as JavaScript.
    const rootPath = await project([
      "next.config.ts",
      "prisma.config.ts",
      "app/page.jsx",
    ]);
    expect(await detector.detect(contextFor(rootPath))).toBe("javascript");
  });

  it("falls back to JavaScript when there is no TypeScript signal", async () => {
    const rootPath = await project(["app/page.jsx"]);
    expect(await detector.detect(contextFor(rootPath))).toBe("javascript");
  });

  it("respects a framework that already reports TypeScript", async () => {
    const rootPath = await project([]);
    const context = contextFor(rootPath);
    context.framework = { isTypeScript: true } as ProjectContext["framework"];
    expect(await detector.detect(context)).toBe("typescript");
  });

  it("apply() writes the result onto the context", () => {
    const context = createBaseContext({
      config: defaultConfig,
      rootPath: os.tmpdir(),
    });
    detector.apply(context, "javascript");
    expect(context.language).toBe("javascript");
  });
});

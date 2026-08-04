import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "../../core/context/builder";
import { defaultConfig } from "../../config/defaults";
import { getFs } from "../../utils/fs";
import { detectTailwind } from "./tailwind-detector";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

async function project(files: Record<string, string>): Promise<string> {
  const fs = await getFs();
  const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-tw-"));
  created.push(rootPath);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(rootPath, rel);
    await fs.ensureDir(path.dirname(full));
    await fs.writeFile(full, content, "utf-8");
  }
  return rootPath;
}

describe("detectTailwind", () => {
  it("reports not configured with no Tailwind dependency", async () => {
    const rootPath = await project({ "package.json": "{}" });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectTailwind(context);

    expect(result.configured).toBe(false);
    expect(result.version).toBeNull();
  });

  it("detects v4 from @tailwindcss/postcss", async () => {
    const rootPath = await project({
      "package.json": JSON.stringify({
        devDependencies: { "@tailwindcss/postcss": "4.0.0" },
      }),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectTailwind(context);

    expect(result.configured).toBe(true);
    expect(result.version).toBe("v4");
  });

  it("detects v3 from tailwindcss without the v4 postcss plugin", async () => {
    const rootPath = await project({
      "package.json": JSON.stringify({
        devDependencies: { tailwindcss: "3.4.0" },
      }),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectTailwind(context);

    expect(result.configured).toBe(true);
    expect(result.version).toBe("v3");
  });

  it("prefers v4 when both tailwindcss and the v4 plugin are present", async () => {
    const rootPath = await project({
      "package.json": JSON.stringify({
        devDependencies: {
          tailwindcss: "4.0.0",
          "@tailwindcss/postcss": "4.0.0",
        },
      }),
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectTailwind(context);

    expect(result.version).toBe("v4");
  });

  it("identifies the App Router entry and global CSS location", async () => {
    const rootPath = await project({
      "package.json": JSON.stringify({
        devDependencies: { "@tailwindcss/postcss": "4.0.0" },
      }),
      "app/layout.tsx": "import './globals.css';\nexport default function L(){return null}",
      "app/globals.css": "@import 'tailwindcss';",
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    const result = await detectTailwind(context);

    expect(result.routerType).toBe("app");
    expect(result.entryFile).toBe(path.join("app", "layout.tsx"));
    expect(result.globalCssImported).toBe(true);
  });
});

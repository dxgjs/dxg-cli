import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { createBaseContext } from "../../core/context/builder";
import { defaultConfig } from "../../config/defaults";
import { getFs } from "../../utils/fs";
import { detectShadcn } from "./shadcn-detector";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

describe("detectShadcn", () => {
  it("detects components.json in the project root", async () => {
    const fs = await getFs();
    const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-shadcn-"));
    created.push(rootPath);
    await fs.writeFile(path.join(rootPath, "components.json"), "{}", "utf-8");
    const context = createBaseContext({ config: defaultConfig, rootPath });

    await expect(detectShadcn(context)).resolves.toEqual({
      initialized: true,
      configPath: "components.json",
    });
  });
});

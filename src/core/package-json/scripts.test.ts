import { afterEach, describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { defaultConfig } from "../../config/defaults";
import { createBaseContext } from "../context/builder";
import { getFs } from "../../utils/fs";
import { addPackageScripts } from "./scripts";

const created: string[] = [];

afterEach(async () => {
  const fs = await getFs();
  await Promise.all(created.splice(0).map((dir) => fs.remove(dir)));
});

describe("addPackageScripts", () => {
  it("adds only missing scripts and records the modification", async () => {
    const fs = await getFs();
    const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-scripts-"));
    created.push(rootPath);
    await fs.writeJson(path.join(rootPath, "package.json"), {
      scripts: { existing: "keep-me" },
    });
    const context = createBaseContext({ config: defaultConfig, rootPath });

    await addPackageScripts(context, {
      label: "Test",
      scripts: { existing: "replace-me", added: "run-added" },
    });

    const result = await fs.readJson(path.join(rootPath, "package.json"));
    expect(result.scripts).toEqual({
      existing: "keep-me",
      added: "run-added",
    });
    expect(context.operations[0].description).toBe(
      "Added Test scripts to package.json",
    );
  });
});

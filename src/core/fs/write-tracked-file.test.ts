import { describe, it, expect, beforeEach, afterEach } from "vitest";
import path from "node:path";
import os from "node:os";
import { getFs } from "../../utils/fs";
import { writeTrackedFile } from "./write-tracked-file";
import { createBaseContext } from "../context/builder";
import type { ValidatedDxgConfig } from "../../config/schema";

let tempDir: string;
let ctx: ReturnType<typeof createBaseContext>;

// Minimal valid config for createBaseContext
const mockConfig: ValidatedDxgConfig = {};

describe("writeTrackedFile", () => {
  beforeEach(async () => {
    const fs = await getFs();
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), "dxg-test-"));
    ctx = createBaseContext({ rootPath: tempDir, config: mockConfig });
  });

  afterEach(async () => {
    const fs = await getFs();
    await fs.remove(tempDir);
  });

  it("creates a new file atomically", async () => {
    const target = path.join(tempDir, "nested", "file.ts");
    await writeTrackedFile(ctx, target, "export const x = 1;\n");

    const fs = await getFs();
    const content = await fs.readFile(target, "utf-8");
    expect(content).toBe("export const x = 1;\n");

    // No temp files should remain
    const entries = await fs.readdir(path.join(tempDir, "nested"));
    expect(entries).toEqual(["file.ts"]);
  });

  it("overwrites an existing file without leaving temp files", async () => {
    const target = path.join(tempDir, "file.ts");
    const fs = await getFs();
    await fs.writeFile(target, "old content", "utf-8");

    ctx = createBaseContext({
      rootPath: tempDir,
      config: mockConfig,
      force: true,
    });
    await writeTrackedFile(ctx, target, "new content\n");

    const content = await fs.readFile(target, "utf-8");
    expect(content).toBe("new content\n");
    expect(await fs.readdir(tempDir)).toEqual(["file.ts"]);
  });

  it("records create vs regenerate vs modify correctly in dry-run", async () => {
    const target = path.join(tempDir, "file.ts");
    const fs = await getFs();
    await fs.writeFile(target, "existing", "utf-8");

    // dry-run create
    ctx = createBaseContext({
      rootPath: tempDir,
      config: mockConfig,
      mode: "dry-run",
    });
    await writeTrackedFile(ctx, target, "new content");
    expect(ctx.operations[0].type).toBe("modify");

    // dry-run regenerate (force)
    ctx = createBaseContext({
      rootPath: tempDir,
      config: mockConfig,
      mode: "dry-run",
      force: true,
    });
    await writeTrackedFile(ctx, target, "new content");
    expect(ctx.operations[0].type).toBe("regenerate");
  });

  it("cleans up temp file if move fails", async () => {
    const fs = await getFs();
    const target = path.join(tempDir, "file.ts");

    // Create a directory with the same name to force move failure
    await fs.ensureDir(target);

    await expect(writeTrackedFile(ctx, target, "content")).rejects.toThrow();

    // Temp file should be cleaned up
    const entries = await fs.readdir(tempDir);
    expect(entries.filter((e: string) => e.includes(".dxg-tmp"))).toEqual([]);
  });
});

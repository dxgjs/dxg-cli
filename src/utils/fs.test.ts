import { describe, it, expect } from "vitest";

// The promise must resolve once; later calls reuse the cached reference
// without re-importing.
describe("getFs caching", () => {
  it("resolves the same module object on repeated calls", async () => {
    // Import the real module (not a mock) to assert identity.
    const { getFs } = await import("./fs");

    const first = await getFs();
    const second = await getFs();
    const third = await getFs();

    expect(first).toBe(second);
    expect(second).toBe(third);
  });

  it("returns a working fs-extra handle", async () => {
    const { getFs } = await import("./fs");
    const fs = await getFs();

    // Smoke test: fs-extra exposes these methods.
    expect(typeof fs.pathExists).toBe("function");
    expect(typeof fs.readJson).toBe("function");
    expect(typeof fs.writeFile).toBe("function");
  });
});

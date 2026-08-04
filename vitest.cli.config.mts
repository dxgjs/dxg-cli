import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/cli/**/*.blackbox.ts"],
    testTimeout: 30_000,
  },
});

import { defineConfig } from "vitest/config";

// The tests that need Docker and the image of adapters/jvm.
export default defineConfig({
  test: { include: ["tests/docker/*.test.ts"], testTimeout: 600_000, hookTimeout: 600_000 },
});

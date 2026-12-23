import { defineConfig } from "vitest/config";

// Only our own tests. The tools that we download into .cache bring theirs, and must never run.
// Those in tests/docker need an image and have their own configuration.
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"], exclude: ["tests/docker/**"] },
});

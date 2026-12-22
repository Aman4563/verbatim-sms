import { defineConfig } from "vitest/config";

// Only our own tests. The tools that we download into .cache bring theirs, and must never run.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"] } });

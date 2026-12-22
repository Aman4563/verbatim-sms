import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "web/tests",
  // One browser at a time: a person may be using the same computer.
  workers: 1,
  reporter: "line",
  forbidOnly: process.env.CI !== undefined,
  use: { browserName: "chromium", viewport: { width: 1440, height: 900 } },
});

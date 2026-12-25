import { defineConfig } from "@playwright/test";

/** These are about the tools and the label check, which need no more than one browser. */
const ONE_BROWSER = ["tools.spec.ts", "check.spec.ts"];

export default defineConfig({
  testDir: "web/tests",
  // One browser at a time: a person may be using the same computer.
  workers: 1,
  reporter: "line",
  forbidOnly: process.env.CI !== undefined,
  use: { viewport: { width: 1440, height: 900 } },
  projects: [
    { name: "chromium", use: { browserName: "chromium" } },
    { name: "firefox", use: { browserName: "firefox" }, testIgnore: ONE_BROWSER },
    { name: "webkit", use: { browserName: "webkit" }, testIgnore: ONE_BROWSER },
  ],
});

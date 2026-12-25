/** A browser as a visitor has it, for the tests that ask what can get out of the page. */
import { type BrowserContext, test as base, type LaunchOptions } from "@playwright/test";

/**
 * What a visitor's browser does by itself. Playwright turns some of it off, and then a way out looks shut that isn't.
 * Chromium, for one, connects ahead only in a normal window of the full browser, and not in the private kind of window
 * that a test usually gets.
 */
const LIKE_A_VISITOR: Record<string, LaunchOptions> = {
  chromium: { channel: "chromium" },
  firefox: {
    firefoxUserPrefs: {
      // Otherwise WebRTC leaves out this computer, and here is where the listeners are.
      "media.peerconnection.ice.loopback": true,
      "network.dns.disablePrefetch": false,
      "network.http.speculative-parallel-limit": 20,
      "network.prefetch-next": true,
      "network.preconnect": true,
      "network.preload": true,
    },
  },
};

export const test = base.extend<object, { visitor: BrowserContext }>({
  visitor: [
    async ({ playwright, browserName }, use) => {
      // An empty path makes a new profile that is deleted afterwards.
      const context = await playwright[browserName].launchPersistentContext(
        "",
        LIKE_A_VISITOR[browserName] ?? {},
      );
      await use(context);
      await context.close();
    },
    { scope: "worker" },
  ],
});
export { expect } from "@playwright/test";

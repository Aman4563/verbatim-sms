/**
 * Photograph the page as a visitor sees it, on a laptop and on a phone, light and dark. Only our own invented messages are
 * in the pictures.
 *
 * Usage: node web/pictures.ts <folder>
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { buildPage } from "./build.ts";
import { serve } from "./serve.ts";

const SIZES = {
  laptop: { width: 1440, height: 900 },
  tablet: { width: 820, height: 1180 },
  phone: { width: 390, height: 844 },
};
/** After the message that the page opens with: one more of ours, and one as a visitor would paste it. */
const SAMPLE = "One-time password";
const OWN =
  "Rs.90.00 debited from A/c XX4521 to ASHA STORES on 05-01-26. UPI Ref 12. Avl Bal Rs.700.00";

const folder = process.argv[2];
if (folder === undefined) throw new Error("name the folder for the pictures");
mkdirSync(folder, { recursive: true });

const served = await serve(await buildPage());
const browser = await chromium.launch();
try {
  for (const [size, viewport] of Object.entries(SIZES)) {
    for (const colorScheme of ["light", "dark"] as const) {
      const page = await browser.newPage({ viewport, colorScheme, reducedMotion: "reduce" });
      await page.goto(served.url);
      const frame = page.frameLocator("iframe");
      const shoot = async (name: string, fullPage = false) => {
        await frame.locator('.answers[aria-busy="false"]').waitFor();
        await page.evaluate(() => document.fonts.ready);
        const path = join(folder, `${size}-${colorScheme}-${name}.png`);
        await page.screenshot({ path, fullPage });
      };
      await shoot("first");
      await shoot("whole", true);
      await frame.getByRole("button", { name: SAMPLE, exact: true }).click();
      await shoot("sample", true);
      await frame.getByLabel("Message", { exact: true }).fill(OWN);
      await shoot("own", true);
      await page.close();
    }
  }
} finally {
  await browser.close();
  served.close();
}

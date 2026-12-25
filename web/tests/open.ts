/** Opens the page as it is built and uses it as a person does. */
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  test as base,
  errors,
  expect,
  type FrameLocator,
  type Locator,
  type Page,
} from "@playwright/test";
import type { Field } from "../../src/core/types.ts";
import { type Page as Built, buildPage, type Options } from "../build.ts";
import { type Served, serve } from "../serve.ts";

export class Demo {
  readonly page: Page;
  readonly served: Served;
  readonly frame: FrameLocator;
  readonly box: Locator;
  readonly sender: Locator;
  readonly verdict: Locator;

  constructor(page: Page, served: Served) {
    this.page = page;
    this.served = served;
    this.frame = page.frameLocator("iframe");
    this.box = this.frame.getByLabel("Message", { exact: true });
    this.sender = this.frame.getByLabel("From", { exact: true });
    this.verdict = this.frame.locator("#verdict");
  }

  /** All tools have answered. */
  async settled(): Promise<void> {
    await expect(this.frame.locator(".answers")).toHaveAttribute("aria-busy", "false", {
      timeout: 15_000,
    });
  }

  async read(text: string, sender = ""): Promise<void> {
    await this.sender.fill(sender);
    await this.box.fill(text);
    await this.settled();
  }

  async choose(sample: string): Promise<void> {
    await this.frame.getByRole("button", { name: sample, exact: true }).click();
    await this.settled();
  }

  /** All that the page says about a tool. */
  card(tool: string): Locator {
    return this.frame.locator(`[data-tool=${tool}]`);
  }

  cell(tool: string, field: Field): Locator {
    return this.card(tool).locator(`[data-field=${field}]`);
  }

  /** The two documents, for what only a script can see. */
  document() {
    const frame = this.page.frames()[1];
    if (frame === undefined) throw new Error("the page has no frame");
    return frame;
  }
}

/** Building takes a second, and most tests want the same page. */
const built = new Map<string, Promise<Built>>();
function build(options: Options): Promise<Built> {
  const key = JSON.stringify(options);
  const page = built.get(key) ?? buildPage(options);
  built.set(key, page);
  return page;
}

/**
 * Open the page, and in WebKit once more if it doesn't arrive in time. In a test that we ran 225 times, that happened in 3 of
 * about 3,400 openings. In the one that we looked at, the server had been asked, but the window stayed empty. We don't know
 * why. It may be https://bugs.webkit.org/show_bug.cgi?id=327297, where a page with other headers sometimes doesn't arrive
 * either. Only the way to the page may be tried again, and never anything that a test checks. A way out that works only
 * sometimes is one too. GitHub shows the warning on the run. If it happens twice in one run, something may have made it worse,
 * so the test fails.
 */
export async function arrive<Value>(go: (timeout: number) => Promise<Value>): Promise<Value> {
  const SOON = 10_000;
  const LATE = 30_000;
  const { name, outputDir } = base.info().project;
  if (name !== "webkit") return go(LATE);
  return go(SOON).catch((error: Error) => {
    if (!(error instanceof errors.TimeoutError)) throw error;
    const why = error.message.split("\n")[0];
    // GitHub reads it only at the beginning of a line, and the reporter may have begun one.
    console.log(
      `\n::warning title=WebKit::The page didn't arrive and was opened once more: ${why}`,
    );
    // Not all tests run in the same process, so a file counts. Playwright empties this folder before each run.
    const late = join(outputDir, "late.txt");
    mkdirSync(outputDir, { recursive: true });
    appendFileSync(late, "x");
    if (readFileSync(late, "utf8") !== "x")
      throw new Error(`the page didn't arrive for the second time in this run: ${why}`);
    return go(LATE);
  });
}

export const goTo = (page: Page, url: string) => arrive((timeout) => page.goto(url, { timeout }));

/** How the page is built and sent. */
export interface Case extends Options {
  /** A header that gets lost on the way. */
  lost?: string;
}

export async function serveCase({ lost, ...options }: Case): Promise<Served> {
  const { html, headers } = await build(options);
  const sent = Object.entries(headers).filter(([name]) => name !== lost);
  return serve({ html, headers: Object.fromEntries(sent) });
}

export const test = base.extend<{ open: (options?: Case) => Promise<Demo> }>({
  open: async ({ page }, use) => {
    const servers: Served[] = [];
    await use(async (options = {}) => {
      const served = await serveCase(options);
      servers.push(served);
      await goTo(page, served.url);
      await expect(page.locator("html")).toHaveAttribute("data-ready", /.*/, { timeout: 15_000 });
      const demo = new Demo(page, served);
      await demo.settled();
      return demo;
    });
    for (const { close } of servers) close();
  },
});
export { expect } from "@playwright/test";

/** Is there another way back in the history of the tab? By its name, and by calling everything while the site before listens. */
import { runInNewContext } from "node:vm";
import { serve } from "../serve.ts";
import { tryEverything } from "./everything.ts";
import { type Case, serveCase } from "./open.ts";
import { expect, test } from "./visitor.ts";

const LANGUAGE = [...(runInNewContext("Object.getOwnPropertyNames(globalThis)") as string[])];
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const siteBefore = (url: string) => `<!doctype html>
  <title>The site before</title>
  <a href="${url}">Go on</a>
  <script>
    const LAST = 5;
    const entry = Number(location.search.slice(1));
    if (entry > 0) fetch("/heard?" + (LAST + 1 - entry));
    else for (let next = 1; next <= LAST; next += 1) history.pushState(null, "", "?" + next);
  </script>`;

test.setTimeout(8 * 60_000);

for (const [name, options] of [
  ["the page as it should be sent", {}],
  // It shows that the search would find such a function, and that the site would hear it.
  [
    "a page with a function that goes back",
    { first: "(() => { const kept = history; globalThis.sendBack = () => kept.go(-2); })();\n" },
  ],
  ["without the switch-off", { without: ["switch-off", "self-check"] }],
] as [string, Case][]) {
  test(name, async ({ visitor, browserName }) => {
    const served = await serveCase({ ...options, tools: [] });
    const site = await serve({ html: siteBefore(served.url), headers: {} });
    const page = await visitor.newPage();
    await page.goto(site.url.replace("127.0.0.1", "localhost"));
    await page.click("a");
    await page.locator("html[data-ready]").waitFor({ state: "attached" });
    const frame = page.mainFrame().childFrames()[0];
    if (frame === undefined) throw new Error("no frame");
    await frame.locator("textarea").click();

    const names = await frame.evaluate(() => {
      const like = /back|forward|home|travers|histor|undo|redo|reload|^go|goto/i;
      const found: string[] = [];
      const look = (place: string, one: object | null) => {
        for (let owner = one; owner !== null; owner = Object.getPrototypeOf(owner))
          for (const key of Object.getOwnPropertyNames(owner))
            if (like.test(key)) found.push(`${place}.${key}`);
      };
      look("window", globalThis);
      look("document", document);
      look("location", location);
      for (const [key, { value }] of Object.entries(Object.getOwnPropertyDescriptors(globalThis)))
        if (typeof value === "function") {
          look(key, value);
          if (value.prototype) look(`${key}.prototype`, value.prototype);
        }
      const of = globalThis as unknown as Record<string, unknown>;
      return {
        types: ["back", "forward", "home", "history", "navigation"].map((key) => `${key}: ${typeof of[key]}`),
        found: [...new Set(found)].filter((one) => !/prototype\.on|getPrototype/.test(one)),
      };
    });
    console.log(`${browserName}, ${name}: ${names.types.join(", ")} | names: ${names.found.join(" ")}`);

    const search = frame.evaluate(tryEverything, {
      address: "http://127.0.0.1:9/c#/",
      language: LANGUAGE,
      room: 100_000,
    });
    // If the tab goes back, the search ends with its page.
    const end = await search.then(
      ({ tried, things }) => `${tried.length} tries on ${things} things`,
      (error: Error) => `ended: ${error.message.split("\n")[0]}`,
    );
    await sleep(2500);
    const heard = site.asked.filter((line) => line.startsWith("/heard?"));
    console.log(
      `${browserName}, ${name}: ${end} | the site before heard ${JSON.stringify(heard)} | the tab is at ${page.url().replace(served.url, "our page").replace(site.url.replace("127.0.0.1", "localhost"), "the site before")}`,
    );
    if (name === "the page as it should be sent") expect(heard).toEqual([]);
    await page.close();
    served.close();
    site.close();
  });
}

// On a throwaway branch only: if a window that another site opened is late, write down what it is doing.
import { readFileSync, writeFileSync } from "node:fs";

const file = "web/tests/lock.spec.ts";
let text = readFileSync(file, "utf8");
const swap = (from, to) => {
  if (text.split(from).length !== 2) throw new Error(`not found once: ${from}`);
  text = text.replace(from, () => to);
};
swap(
  `      const [page] = await Promise.all([isOpened, first.click("button")]);
      pages.push(page);
`,
  `      const [page] = await Promise.all([isOpened, first.click("button")]);
      pages.push(page);
      const began = performance.now();
      const note = (what: string) => events.push(\`\${what} \${Math.round(performance.now() - began)}\`);
      page.on("request", (request) => note(\`request \${request.url().slice(-8)}\`));
      page.on("response", (response) => note(\`response \${response.status()}\`));
      page.on("requestfailed", (request) => note(\`failed \${request.failure()?.errorText}\`));
      page.on("requestfinished", () => note("finished"));
      page.on("framenavigated", (one) => note(\`navigated \${one === page.mainFrame() ? "top" : "inner"} \${one.url().slice(0, 24)}\`));
      page.on("domcontentloaded", () => note("domcontentloaded"));
      page.on("load", () => note("load"));
      page.on("close", () => note("close"));
      page.on("crash", () => note("crash"));
`,
);
swap(
  `  const first = await visitor.newPage();
  const pages = [first];
`,
  `  const first = await visitor.newPage();
  const pages = [first];
  const events: string[] = [];
`,
);
swap(
  `      await outer?.locator("html[data-ready]").waitFor({ state: "attached", timeout });
`,
  `      await outer?.locator("html[data-ready]").waitFor({ state: "attached", timeout }).catch(async (error) => {
        const page = outer?.page() as Page;
        const soon = (work: Promise<unknown>) =>
          Promise.race([work.catch((why: Error) => why.message.split("\\n")[0]), sleep(3000).then(() => "no answer")]);
        const before = events.join(", ");
        const says = await soon(page.evaluate(() => [document.readyState, location.href, document.title, document.documentElement.outerHTML.length, document.documentElement.dataset.ready ?? "not ready", document.visibilityState].join(" | ")));
        const boxSays = await soon(Promise.resolve(page.frames()[1]?.evaluate(() => [document.readyState, document.body?.childElementCount, document.visibilityState].join(" | ")) ?? "no frame"));
        const site = await soon(first.evaluate(() => document.title));
        const later = await page.locator("html[data-ready]").waitFor({ state: "attached", timeout: 15_000 }).then(() => "arrives later", () => "never arrives");
        console.log("\\nLATE " + JSON.stringify({ lost: options.lost, how, asked: served.asked, url: page.url(), frames: page.frames().length, isClosed: page.isClosed(), says, boxSays, site, later, open: visitor.pages().map((one) => one.url()), before }));
        throw error;
      });
`,
);
writeFileSync(file, text);

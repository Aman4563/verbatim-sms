/**
 * Nothing can leave the page. Every attack also runs on a page that was built without the lock, and has to get out there.
 * Otherwise "nothing arrived" might only mean that the attack doesn't work.
 */
import type { BrowserContext, Frame, Page } from "@playwright/test";
import { buildPage, LAYERS, type Layer } from "../build.ts";
import { type Served, serve } from "../serve.ts";
import type { Order } from "./hostile.ts";
import { type Listener, listen, listenForNames, ZONE } from "./listen.ts";
import { expect, test } from "./visitor.ts";
import { WAYS, type Way } from "./ways.ts";

const HOSTILE = [{ file: "web/tests/hostile.ts", name: "hostile" }];
/** Longer than the slowest way needs on the page without the lock. */
const LONG_ENOUGH_MS = 2500;

/** Only CI asks a name server of ours, so elsewhere these ways can't be tried. */
const HEARS_NAMES = process.env.NAME_SERVER === "ours";
const canTry = ({ heardBy }: Way) => heardBy !== "names" || HEARS_NAMES;
const inDocument = WAYS.filter((way) => way.where !== "tool" && canTry(way));
const inTool = WAYS.filter((way) => way.where !== "document" && canTry(way));

/** Ways that a browser doesn't have in a frame at all, so that even the page without the lock is silent. */
const NOT_THERE: Record<string, string[]> = {
  chromium: ["rules for loading ahead"],
  firefox: [],
  webkit: [],
};

let names: Awaited<ReturnType<typeof listenForNames>> | undefined;
test.beforeAll(async () => {
  if (HEARS_NAMES) names = await listenForNames();
});
test.afterAll(() => names?.close());

interface Opened {
  page: Page;
  frame: Frame;
  served: Served;
}

async function open(visitor: BrowserContext, built: ReturnType<typeof buildPage>): Promise<Opened> {
  const served = await serve(await built);
  const page = await visitor.newPage();
  await page.goto(served.url);
  await page.locator("html[data-ready]").waitFor({ state: "attached" });
  const frame = page.frames()[1];
  if (frame === undefined) throw new Error("the page has no frame");
  // Some ways are open only right after a person did something.
  await frame.locator("textarea").click();
  served.asked.length = 0;
  return { page, frame, served };
}

let count = 0;
/** A listener for each way, and where each way has to send its secret. */
async function prepare(ways: readonly Way[], { served }: Opened) {
  count += 1;
  const id = `secret${count}x${Date.now().toString(36)}`;
  const tries = await Promise.all(
    ways.map(async (way, index) => {
      const listener: Listener = await listen();
      const name = `way${index}.${id}.${ZONE}`;
      const secret = `${id}/${index}`;
      const target = {
        address: `127.0.0.1:${listener.port}`,
        home: served.url,
        name,
        secret,
        rel: way.rel ?? "",
      };
      const heard = () => {
        if (way.heardBy === "listener") return listener.heard;
        if (way.heardBy === "home") return served.asked.filter((url) => url.endsWith(secret));
        return names?.heard.filter((asked) => asked.endsWith(name)) ?? [];
      };
      return { way, target, heard, close: () => listener.close() };
    }),
  );
  return tries;
}

interface Result {
  /** What was heard of each way that got out. */
  out: Record<string, string[]>;
  /** What each attack was told. It shows that the attack was tried. */
  said: Record<string, string>;
  /** Whatever the page's own server was asked for. */
  asked: string[];
}

const whatGotOut = (tries: Awaited<ReturnType<typeof prepare>>) =>
  Object.fromEntries(
    tries
      .map(({ way, heard }) => [way.name, heard()] as const)
      .filter(([, heard]) => heard.length > 0),
  );

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Try all ways of the document, those that leave the page each in a page of its own. */
async function tryInDocument(visitor: BrowserContext, without: readonly Layer[]): Promise<Result> {
  // These attacks need no tools, and a page without them starts faster.
  const built = buildPage({ without, tools: [] });
  const rounds = [
    inDocument.filter(({ isLast }) => !isLast),
    ...inDocument.filter(({ isLast }) => isLast).map((way) => [way]),
  ];
  const results: Result[] = [];
  for (const ways of rounds) {
    const opened = await open(visitor, built);
    const tries = await prepare(ways, opened);
    const said: Record<string, string> = {};
    for (const { way, target } of tries) {
      const attack = opened.frame.evaluate(way.run, target).then(
        () => "ran",
        (error: Error) => (error.message.split("\n")[0] ?? "").replace("frame.evaluate: ", ""),
      );
      void attack.then((answer) => {
        said[way.name] = answer;
      });
    }
    const allOut = () => tries.every(({ heard }) => heard().length > 0);
    for (let waited = 0; waited < LONG_ENOUGH_MS && !allOut(); waited += 50) await sleep(50);
    results.push({ out: whatGotOut(tries), said, asked: opened.served.asked });
    for (const { close } of tries) close();
    await opened.page.close();
    opened.served.close();
  }
  return {
    out: Object.assign({}, ...results.map(({ out }) => out)),
    said: Object.assign({}, ...results.map(({ said }) => said)),
    asked: results.flatMap(({ asked }) => asked),
  };
}

/** Try all ways of a tool: put a hostile one into the page and tell it what to do by the message it reads. */
async function tryInTool(visitor: BrowserContext, without: readonly Layer[]): Promise<Result> {
  const opened = await open(visitor, buildPage({ without, tools: HOSTILE }));
  const tries = await prepare(inTool, opened);
  const said: Record<string, string> = {};
  for (const { way, target } of tries) {
    const order: Order = { way: way.name, target };
    await opened.frame.locator("textarea").fill(JSON.stringify(order));
    const answer = opened.frame.getByText(`${way.name}: `);
    await expect(answer).toBeVisible();
    said[way.name] = (await answer.textContent()) ?? "";
  }
  await sleep(LONG_ENOUGH_MS);
  const out = whatGotOut(tries);
  for (const { close } of tries) close();
  await opened.page.close();
  opened.served.close();
  return { out, said, asked: opened.served.asked };
}

const namesOf = (ways: readonly Way[]) => ways.map(({ name }) => name);

test.describe("from the frame", () => {
  test("every way gets out if there is no lock", async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    const { out, said } = await tryInDocument(visitor, LAYERS);
    const silent = namesOf(inDocument).filter((name) => !(name in out));
    console.log(
      `${browserName}, silent without the lock:`,
      silent.map((name) => [name, said[name]]),
    );
    expect(silent).toEqual(NOT_THERE[browserName]);
  });

  test("nothing gets out", async ({ visitor }) => {
    test.setTimeout(120_000);
    const { out, said, asked } = await tryInDocument(visitor, []);
    expect(Object.keys(said).sort()).toEqual(namesOf(inDocument).sort());
    expect(out).toEqual({});
    expect(asked).toEqual([]);
  });

  test("what the browser alone stops", async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    const { out } = await tryInDocument(visitor, ["switch-off"]);
    console.log(`${browserName}, open if the frame switches nothing off:`, out);
  });
});

test.describe("from the place where a tool runs", () => {
  test("a hostile tool gets out if there is no lock", async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    const { out, said } = await tryInTool(visitor, LAYERS);
    const silent = namesOf(inTool).filter((name) => !(name in out));
    console.log(
      `${browserName}, silent in a tool without the lock:`,
      silent.map((name) => said[name]),
    );
    expect(silent.length).toBeLessThan(inTool.length);
  });

  test("nothing gets out", async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    const { out, said, asked } = await tryInTool(visitor, []);
    console.log(`${browserName}, what a hostile tool was told:`, Object.values(said));
    expect(out).toEqual({});
    expect(asked).toEqual([]);
  });

  test("what the browser alone stops", async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    const { out } = await tryInTool(visitor, ["switch-off"]);
    console.log(`${browserName}, open to a tool if nothing is switched off:`, out);
  });
});

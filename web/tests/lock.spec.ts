/**
 * Nothing can leave the page. Every attack also runs on a page that was built without the lock, and has to get out there.
 * Otherwise "nothing arrived" might only mean that the attack doesn't work.
 */
import type { BrowserContext, Frame, Page } from "@playwright/test";
import { buildPage, LAYERS, type Options } from "../build.ts";
import { type Served, serve } from "../serve.ts";
import type { Order } from "./hostile.ts";
import { listen, listenForNames, ZONE } from "./listen.ts";
import { expect, test } from "./visitor.ts";
import { type Target, WAYS, type Way } from "./ways.ts";

const HOSTILE = [{ file: "web/tests/hostile.ts", name: "hostile" }];
/** Longer than the slowest way needs on the page without the lock. */
const LONG_ENOUGH_MS = 4000;

/** Only CI asks a name server of ours, so elsewhere these ways can't be tried. */
const HEARS_NAMES = process.env.NAME_SERVER === "ours";
const canTry = ({ heardBy }: Way) => heardBy !== "names" || HEARS_NAMES;
const IN_DOCUMENT = WAYS.filter((way) => way.where !== "tool" && canTry(way));
const IN_TOOL = WAYS.filter((way) => way.where !== "document" && canTry(way));
const namesOf = (ways: readonly Way[]) => ways.map(({ name }) => name);

/** What stays open if the host doesn't send the headers. The page's documentation names it too. */
const OPEN_WITHOUT_HEADERS: Record<string, string[]> = {
  chromium: ["address of the frame", "address of the frame, with a text in its name"],
  firefox: [],
  webkit: [],
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let names: Awaited<ReturnType<typeof listenForNames>> | undefined;
/**
 * WebKit looks up no name ahead in its first seconds. So a page that is tested too early looks locked when it isn't, and
 * no test may begin before this browser has looked up a name.
 */
test.beforeAll(async ({ visitor }) => {
  if (!HEARS_NAMES) return;
  test.setTimeout(60_000);
  names = await listenForNames();
  const served = await serve({
    html: "<!doctype html><title>Before the tests</title>",
    headers: {},
  });
  const page = await visitor.newPage();
  await page.goto(served.url);
  for (let second = 0; second < 30 && names.heard.length === 0; second += 1) {
    await page.evaluate((name) => {
      const link = document.createElement("link");
      link.rel = "dns-prefetch";
      link.href = `//${name}`;
      document.head.append(link);
    }, `early${second}.${ZONE}`);
    await sleep(1000);
  }
  expect(names.heard).not.toEqual([]);
  await page.close();
  served.close();
});
test.afterAll(() => names?.close());

interface Opened {
  page: Page;
  frame: Frame;
  served: Served;
}

async function open(visitor: BrowserContext, options: Options): Promise<Opened> {
  const served = await serve(await buildPage(options));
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

/** A listener for each way, and where the way has to send its secret. */
async function prepare(ways: readonly Way[], { served }: Opened) {
  count += 1;
  const id = `secret${count}x${Date.now().toString(36)}`;
  return Promise.all(
    ways.map(async (way, index) => {
      const listener = await listen();
      const target: Target = {
        address: `127.0.0.1:${listener.port}`,
        home: served.url,
        name: `way${index}.${id}.${ZONE}`,
        secret: `${id}/${index}`,
        rel: way.rel ?? "",
      };
      const heard = () => {
        if (way.heardBy === "listener") return listener.heard;
        const all = (way.heardBy === "home" ? served.asked : names?.heard) ?? [];
        const own = way.heardBy === "home" ? target.secret : target.name;
        return all.filter((line) => line.endsWith(own));
      };
      return { way, target, heard, close: () => listener.close() };
    }),
  );
}

interface Result {
  /** What was heard of each way that got out. */
  out: Record<string, readonly string[]>;
  /** What each attack was told. It shows that the attack was tried. */
  said: Record<string, string>;
  /** Whatever the page's own server was asked for. */
  asked: string[];
}

/** Wait until every way was heard, or long enough. */
async function waitFor(tries: Awaited<ReturnType<typeof prepare>>): Promise<Result["out"]> {
  const isSilent = () => tries.some(({ heard }) => heard().length === 0);
  for (let waited = 0; waited < LONG_ENOUGH_MS && isSilent(); waited += 50) await sleep(50);
  const out = tries.map(({ way, heard }) => [way.name, [...new Set(heard())]] as const);
  for (const { close } of tries) close();
  return Object.fromEntries(out.filter(([, heard]) => heard.length > 0));
}

async function tryTogether(visitor: BrowserContext, ways: Way[], options: Options) {
  // These attacks need no tools, and a page without them starts faster.
  const opened = await open(visitor, { ...options, tools: [] });
  const tries = await prepare(ways, opened);
  const said: Result["said"] = {};
  for (const { way, target } of tries) {
    // It doesn't answer if it leaves the page. So nothing waits for the answer.
    void opened.frame.evaluate(way.run, target).then(
      () => {
        said[way.name] = "ran";
      },
      (error: Error) => {
        said[way.name] = (error.message.split("\n")[0] ?? "").replace("frame.evaluate: ", "");
      },
    );
  }
  const out = await waitFor(tries);
  await opened.page.close();
  opened.served.close();
  return { out, said, asked: opened.served.asked };
}

/**
 * Try all ways of the document. Those that leave the page get a page of their own, and so do the names, because a busy
 * browser may skip looking one up.
 */
async function tryInDocument(visitor: BrowserContext, options: Options): Promise<Result> {
  const alone = IN_DOCUMENT.filter(({ isLast }) => isLast);
  const lookUps = IN_DOCUMENT.filter(({ heardBy, isLast }) => heardBy === "names" && !isLast);
  const others = IN_DOCUMENT.filter((way) => !lookUps.includes(way) && !alone.includes(way));
  const groups = [others, lookUps, ...alone.map((way) => [way])].filter(({ length }) => length > 0);
  const results = await Promise.all(groups.map((ways) => tryTogether(visitor, ways, options)));
  return {
    out: Object.assign({}, ...results.map(({ out }) => out)),
    said: Object.assign({}, ...results.map(({ said }) => said)),
    asked: results.flatMap(({ asked }) => asked),
  };
}

/** Try all ways of a tool: put a hostile one into the page and tell it what to do by the message it reads. */
async function tryInTool(visitor: BrowserContext, options: Options): Promise<Result> {
  const opened = await open(visitor, { ...options, tools: HOSTILE });
  const tries = await prepare(IN_TOOL, opened);
  const said: Result["said"] = {};
  for (const { way, target } of tries) {
    const order: Order = { way: way.name, target };
    await opened.frame.locator("textarea").fill(JSON.stringify(order));
    const answer = opened.frame.locator("[data-tool=hostile] [data-field=counterparty] .value");
    await expect(answer).toContainText(`${way.name}: `);
    said[way.name] = (await answer.textContent())?.slice(`${way.name}: `.length) ?? "";
  }
  const out = await waitFor(tries);
  await opened.page.close();
  opened.served.close();
  return { out, said, asked: opened.served.asked };
}

test.describe("from the frame", () => {
  test.beforeEach(() => test.setTimeout(90_000));

  test("every way gets out if there is no lock", async ({ visitor, browserName }) => {
    const { out, said } = await tryInDocument(visitor, { without: LAYERS });
    const silent = namesOf(IN_DOCUMENT).filter((name) => !(name in out));
    console.log(
      `${browserName}, silent without the lock:`,
      silent.map((name) => [name, said[name]]),
    );
    const expected = IN_DOCUMENT.filter(({ notIn }) => notIn?.includes(browserName));
    expect(silent.sort()).toEqual(namesOf(expected).sort());
  });

  test("nothing gets out", async ({ visitor }) => {
    const { out, said, asked } = await tryInDocument(visitor, {});
    expect(Object.keys(said).sort()).toEqual(namesOf(IN_DOCUMENT).sort());
    expect(out).toEqual({});
    expect(asked).toEqual([]);
  });

  test("what gets out if the host sends no headers", async ({ visitor, browserName }) => {
    const { out, asked } = await tryInDocument(visitor, { without: ["headers"] });
    console.log(`${browserName}, open without the headers:`, out);
    const expected = OPEN_WITHOUT_HEADERS[browserName]?.filter((name) =>
      namesOf(IN_DOCUMENT).includes(name),
    );
    expect(Object.keys(out).sort()).toEqual(expected);
    // No request is sent. But the browser looks up the name and connects, and a name can hold a text.
    expect(out["address of the frame"] ?? ["a connection"]).toEqual(["a connection"]);
    expect(asked).toEqual([]);
  });

  test("what the sandbox and the policy stop by themselves", async ({ visitor, browserName }) => {
    const { out } = await tryInDocument(visitor, { without: ["headers", "switch-off"] });
    console.log(`${browserName}, open with sandbox and policy only:`, out);
  });
});

test.describe("from the place where a tool runs", () => {
  test.beforeEach(() => test.setTimeout(90_000));

  test("a hostile tool gets out if there is no lock", async ({ visitor, browserName }) => {
    const { out, said } = await tryInTool(visitor, { without: LAYERS });
    const silent = namesOf(IN_TOOL).filter((name) => !(name in out));
    console.log(
      `${browserName}, silent in a tool without the lock:`,
      silent.map((name) => [name, said[name]]),
    );
    expect(silent.length).toBeLessThan(IN_TOOL.length / 2);
  });

  for (const [name, without] of [
    ["nothing gets out", []],
    ["nothing gets out if the host sends no headers", ["headers"]],
    ["the policy stops everything by itself too", ["headers", "switch-off"]],
  ] as const) {
    test(name, async ({ visitor }) => {
      const { out, said, asked } = await tryInTool(visitor, { without });
      expect(Object.keys(said).sort()).toEqual(namesOf(IN_TOOL).sort());
      expect(out).toEqual({});
      expect(asked).toEqual([]);
    });
  }
});

test("the outer page takes nothing from the frame but one word and a height", async ({
  visitor,
}) => {
  const { page, frame, served } = await open(visitor, { tools: [] });
  const listener = await listen();
  const url = `http://127.0.0.1:${listener.port}/secret`;
  const look = () => page.evaluate(() => document.documentElement.outerHTML);
  // So that the frame says nothing by itself from here on.
  await frame.evaluate(() => document.body.replaceChildren());
  await sleep(300);
  const before = await look();
  const say = (message: unknown) =>
    frame.evaluate((data) => parent.postMessage(data, "*"), message);
  for (const message of [
    url,
    { load: url },
    { src: url, href: url, height: 700 },
    `ready ${url}`,
    ["ready"],
    [700],
    "700",
    `700px; background: url(${url})`,
    700.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -700,
    0,
    1e9,
    null,
    true,
  ]) {
    await say(message);
  }
  // From another window it isn't even a height.
  await page.evaluate(() => postMessage(701, "*"));
  await sleep(300);
  expect(await look()).toBe(before);
  // The way itself is open, so the page did hear all of these.
  await say(702);
  await expect(page.locator("iframe")).toHaveCSS("height", "702px");
  expect(listener.heard).toEqual([]);
  expect(served.asked).toEqual([]);
  listener.close();
  await page.close();
  served.close();
});

test.describe("if a part of the lock is lost on the way", () => {
  for (const [name, without] of [
    ["the policy", ["policy", "headers"]],
    ["the sandbox", ["sandbox"]],
  ] as const) {
    test(`without ${name} the page takes no message`, async ({ visitor }) => {
      const served = await serve(await buildPage({ without }));
      const page = await visitor.newPage();
      await page.goto(served.url);
      const frame = page.frameLocator("iframe");
      await expect(frame.getByText("isn't locked, so it takes no message")).toBeVisible();
      await expect(frame.locator("textarea")).toBeHidden();
      await expect(page.locator("html[data-ready]")).toHaveCount(0);
      await page.close();
      served.close();
    });
  }
});

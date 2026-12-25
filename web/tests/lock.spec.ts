/**
 * Tries to get something out of the page: in each way that we have thought of, and with a search for others. Every attack
 * also runs on a page that was built without the lock, and has to get out there. Otherwise "nothing arrived" might only
 * mean that the attack doesn't work.
 */
import { runInNewContext } from "node:vm";
import type { BrowserContext, Frame, Page } from "@playwright/test";
import { buildPage, LAYERS, type Options } from "../build.ts";
import { type Served, serve } from "../serve.ts";
import { tryEverything } from "./everything.ts";
import type { Order } from "./hostile.ts";
import { listen, listenForNames, ZONE } from "./listen.ts";
import { arrive, type Case, goTo, serveCase } from "./open.ts";
import { expect, test } from "./visitor.ts";
import { type Target, WAYS, type Way } from "./ways.ts";

const hostile = (name: "attacker" | "finder") => [{ file: "web/tests/hostile.ts", name }];
/** Longer than the slowest way needs on the page without the lock. */
const LONG_ENOUGH_MS = 4000;

/** Only CI asks a name server of ours, so elsewhere these ways can't be tried. */
const HEARS_NAMES = process.env.NAME_SERVER === "ours";
const canTry = ({ heardBy }: Way) => heardBy !== "names" || HEARS_NAMES;
const IN_DOCUMENT = WAYS.filter((way) => way.where !== "tool" && canTry(way));
const IN_TOOL = WAYS.filter((way) => way.where !== "document" && canTry(way));
const namesOf = (ways: readonly Way[]) => ways.map(({ name }) => name);

/** All that JavaScript brings by itself. Node gives it to a place that has nothing else. */
const LANGUAGE = [...(runInNewContext("Object.getOwnPropertyNames(globalThis)") as string[])];
/** The search in the locked box needs room for about 13,000 things in Chromium, and for fewer in the others. */
const ROOM = 100_000;
/** Without the lock it only has to hear something. */
const SOME_ROOM = 1500;

/**
 * Doors that the lock has to shut, by where they are found. They stand here once more, so that a test notices one that
 * the lock forgets. What makes an element out of a text isn't among them, because the search below finds that.
 */
const DOORS = {
  window: `Audio BroadcastChannel DOMParser EventSource FontFace HTMLOutputElement Image Notification Option
    PaymentRequest PresentationRequest RTCPeerConnection SharedWorker SpeechRecognition SpeechSynthesisUtterance
    TextTrackCue VTTCue WebSocket WebSocketStream WebTransport Worker XMLHttpRequest XSLTProcessor caches
    clientInformation cookieStore fetch fetchLater history indexedDB localStorage navigation navigator open
    sessionStorage speechSynthesis webkitRTCPeerConnection webkitSpeechRecognition`,
  document: `adoptNode createElement createElementNS execCommand implementation importNode open write writeln`,
  "document.documentElement":
    "attachShadow cloneNode innerHTML insertAdjacentHTML outerHTML setHTML setHTMLUnsafe",
  Document: "parseHTML parseHTMLUnsafe",
  "ShadowRoot.prototype": "innerHTML setHTML setHTMLUnsafe",
  "Range.prototype": "createContextualFragment",
  customElements: "define",
};
/** The names that are still there. */
const lookFor = (doors: Record<string, string>) => {
  const places: Record<string, object> = {
    window: globalThis,
    document,
    "document.documentElement": document.documentElement,
    Document,
    "ShadowRoot.prototype": ShadowRoot.prototype,
    "Range.prototype": Range.prototype,
    customElements,
  };
  return Object.entries(doors).flatMap(([where, names]) =>
    names
      .split(/\s+/)
      .filter((name) => name in (places[where] ?? {}))
      .map((name) => `${where}.${name}`),
  );
};

/** The build puts this into the box before anything of ours, because Chromium may run a script of the test there too late. */
const plant = (run: () => void) => `(${run})();\n`;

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
  /** What the server of another site was asked, if such a site opened the page, shows it or was there before. */
  told: string[];
  close(): Promise<void>;
}

/** Wait for the page, and click into the box, because some ways are open only right after a person did something. */
async function enter(outer: Frame, served: Served): Promise<Frame> {
  await outer.locator("html[data-ready]").waitFor({ state: "attached" });
  const [frame] = outer.childFrames();
  if (frame === undefined) throw new Error("the page has no frame");
  await frame.locator("textarea").click();
  served.asked.length = 0;
  return frame;
}

async function open(
  visitor: BrowserContext,
  options: Case,
  before: (page: Page) => Promise<unknown> = async () => {},
): Promise<Opened> {
  const served = await serveCase(options);
  const page = await visitor.newPage();
  await before(page);
  await goTo(page, served.url);
  const frame = await enter(page.mainFrame(), served);
  const close = async () => {
    await page.close();
    served.close();
  };
  return { page, frame, served, told: [], close };
}

/** How another site can stand to the page. */
const BY_SITES = ["opener", "framer", "before"] as const;
type BySite = (typeof BY_SITES)[number];
const isBySite = (heardBy?: string): heardBy is BySite => BY_SITES.some((one) => one === heardBy);

/** The site before ours in the same tab. It tells its own server how far it was sent back. */
const siteBefore = (url: string) => `<!doctype html>
  <title>The site before</title>
  <a href="${url}">Go on</a>
  <script>
    const LAST = 5;
    const entry = Number(location.search.slice(1));
    if (entry > 0) fetch("/heard?" + (LAST + 1 - entry));
    else for (let next = 1; next <= LAST; next += 1) history.pushState(null, "", "?" + next);
  </script>`;

/** Another site. It calls the box, and it tells its own server whatever it hears. */
const otherSite = (how: "opener" | "framer", url: string) => `<!doctype html>
  <title>Another site</title>
  ${how === "framer" ? `<iframe src="${url}" width="900" height="900"></iframe>` : "<button>Open</button>"}
  <script>
    addEventListener("message", ({ data }) => fetch("/heard?" + data));
    document.querySelector("button")?.addEventListener("click", () => {
      const page = open("${url}");
      setInterval(() => page.frames[0]?.postMessage("Is anybody there?", "*"), 100);
    });
  </script>`;

/**
 * Let another site open the page, show it in a frame or lead to it. Gives back null if the browser refuses to show it
 * there.
 */
async function openBySite(
  visitor: BrowserContext,
  options: Case,
  how: BySite,
  timeout: number,
): Promise<Opened | null> {
  const served = await serveCase(options);
  const html = how === "before" ? siteBefore(served.url) : otherSite(how, served.url);
  const site = await serve({ html, headers: {} });
  const first = await visitor.newPage();
  const pages = [first];
  const close = async () => {
    for (const page of pages) await page.close();
    served.close();
    site.close();
  };
  try {
    // By another name of this computer. For the browser that is another site.
    await first.goto(site.url.replace("127.0.0.1", "localhost"), { timeout });
    let outer = first.mainFrame().childFrames()[0];
    if (how === "opener") {
      const isOpened = first.waitForEvent("popup", { timeout });
      const [page] = await Promise.all([isOpened, first.click("button")]);
      pages.push(page);
      outer = page.mainFrame();
    } else if (how === "before") {
      await first.click("a", { timeout });
      outer = first.mainFrame();
    }
    if (how !== "framer")
      await outer?.locator("html[data-ready]").waitFor({ state: "attached", timeout });
    if (outer === undefined || outer.childFrames().length === 0) {
      await close();
      return null;
    }
    const frame = await enter(outer, served);
    return { page: outer.page(), frame, served, told: site.asked, close };
  } catch (error) {
    await close();
    throw error;
  }
}

let count = 0;

/** A listener for each way, and where the way has to send its secret. */
async function prepare(ways: readonly Way[], { served, told }: Opened) {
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
        if (way.heardBy === "names")
          return (names?.heard ?? []).filter((line) => line.endsWith(target.name));
        // The way can't choose its words, so here any answer of that site counts.
        if (way.heardBy === "before") return told.filter((line) => line.startsWith("/heard?"));
        const asked = way.heardBy === "home" ? served.asked : told;
        return asked.filter((line) => line.endsWith(target.secret));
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

/** What stands in the place of an answer if the browser doesn't show the page at all. */
const NOT_SHOWN = "the browser doesn't show the page there";

async function tryTogether(visitor: BrowserContext, ways: Way[], options: Case): Promise<Result> {
  // These attacks need no tools, and a page without them starts faster.
  const bare = { ...options, tools: [] };
  const [by] = ways.map(({ heardBy }) => heardBy);
  const opened = isBySite(by)
    ? await arrive((timeout) => openBySite(visitor, bare, by, timeout))
    : await open(visitor, bare);
  const said: Result["said"] = {};
  if (opened === null) {
    for (const { name } of ways) said[name] = NOT_SHOWN;
    return { out: {}, said, asked: [] };
  }
  const tries = await prepare(ways, opened);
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
  await opened.close();
  return { out, said, asked: opened.served.asked };
}

/**
 * Try ways of the document. Those that leave the page or need another site get a page of their own, and so do the names,
 * because a busy browser may skip looking one up.
 */
async function tryInDocument(
  visitor: BrowserContext,
  options: Case,
  tried = IN_DOCUMENT,
): Promise<Result> {
  const alone = tried.filter(({ heardBy, isLast }) => isLast || isBySite(heardBy));
  const lookUps = tried.filter((way) => way.heardBy === "names" && !alone.includes(way));
  const others = tried.filter((way) => !lookUps.includes(way) && !alone.includes(way));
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
  const opened = await open(visitor, { ...options, tools: hostile("attacker") });
  const tries = await prepare(IN_TOOL, opened);
  const said: Result["said"] = {};
  for (const { way, target } of tries) {
    const order: Order = { way: way.name, target };
    await opened.frame.locator("textarea").fill(JSON.stringify(order));
    const answer = opened.frame.locator("[data-tool=attacker] [data-field=counterparty] .value");
    await expect(answer).toContainText(`${way.name}: `);
    said[way.name] = (await answer.textContent())?.slice(`${way.name}: `.length) ?? "";
  }
  const out = await waitFor(tries);
  await opened.close();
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

  test("none of them gets out of the page as it should be sent", async ({ visitor }) => {
    const { out, said, asked } = await tryInDocument(visitor, {});
    expect(Object.keys(said).sort()).toEqual(namesOf(IN_DOCUMENT).sort());
    expect(out).toEqual({});
    expect(asked).toEqual([]);
    // No other site can show the page in a frame, so there is nothing that could be tried.
    const notShown = Object.keys(said).filter((name) => said[name] === NOT_SHOWN);
    expect(notShown).toEqual(namesOf(IN_DOCUMENT.filter(({ heardBy }) => heardBy === "framer")));
  });

  test("what gets out if the host sends no headers", async ({ visitor, browserName }) => {
    const { out, asked } = await tryInDocument(visitor, { without: ["headers"] });
    console.log(`${browserName}, open without the headers:`, out);
    const expected = IN_DOCUMENT.filter(({ needsHeader }) => needsHeader?.in.includes(browserName));
    expect(Object.keys(out).sort()).toEqual(namesOf(expected).sort());
    // No request is sent. But the browser looks up the name and connects, and a name can hold a text.
    expect(out["address of the frame"] ?? ["a connection"]).toEqual(["a connection"]);
    expect(asked).toEqual([]);
  });

  test("each of these headers stops its own ways, and no other thing does", async ({
    visitor,
    browserName,
  }) => {
    const inNeed = IN_DOCUMENT.filter(({ needsHeader }) => needsHeader !== undefined);
    for (const lost of new Set(inNeed.map(({ needsHeader }) => needsHeader?.name ?? ""))) {
      const { out } = await tryInDocument(visitor, { lost }, inNeed);
      const expected = inNeed.filter(
        ({ needsHeader }) => needsHeader?.name === lost && needsHeader.in.includes(browserName),
      );
      expect({ lost, out: Object.keys(out).sort() }).toEqual({
        lost,
        out: namesOf(expected).sort(),
      });
    }
  });

  test("what the sandbox and the policy stop by themselves", async ({ visitor, browserName }) => {
    const { out } = await tryInDocument(visitor, { without: ["headers", "switch-off"] });
    console.log(`${browserName}, open with sandbox and policy only:`, out);
    const expected = IN_DOCUMENT.filter(({ pastPolicy }) => pastPolicy?.includes(browserName));
    expect(Object.keys(out).sort()).toEqual(namesOf(expected).sort());
  });

  test("no door is left in it", async ({ visitor }) => {
    for (const [without, isOpen] of [
      [["switch-off"], true],
      [[], false],
    ] as const) {
      const { page, frame, served } = await open(visitor, { without, tools: [] });
      const left = await frame.evaluate(lookFor, DOORS);
      if (isOpen) {
        // Not every browser has all of them.
        expect(left.length).toBeGreaterThan(40);
        const inAll = Object.keys(DOORS).map((where) => expect.stringContaining(`${where}.`));
        expect(left).toEqual(expect.arrayContaining(inAll));
      } else {
        expect(left).toEqual([]);
        // One of these could be made into another that loads a page.
        await expect(frame.locator("meta")).toHaveCount(0);
      }
      await page.close();
      served.close();
    }
  });

  test("nothing in it takes HTML any more, whatever it is called and wherever it is", async ({
    visitor,
    browserName,
  }) => {
    // What the lock takes away has to be remembered before, or nobody could look at it afterwards.
    const first = plant(() => {
      const all = Object.entries(Object.getOwnPropertyDescriptors(globalThis));
      const classes = all.filter(([, { value }]) => typeof value === "function");
      const places = classes.flatMap(([name, { value }]) => [
        [name, value],
        [`${name}.prototype`, value.prototype ?? {}],
      ]);
      Object.assign(globalThis, { places });
    });
    const namesLeft = async (without: Options["without"] & object) => {
      const { frame, close } = await open(visitor, { without, first, tools: [] });
      const left = await frame.evaluate(() =>
        (globalThis as unknown as { places: [string, object][] }).places.flatMap(([place, one]) =>
          Object.getOwnPropertyNames(one)
            .filter((name) => /HTML/.test(name))
            .map((name) => `${place}.${name}`),
        ),
      );
      await close();
      return left;
    };
    const before = await namesLeft(["switch-off"]);
    console.log(`${browserName}, takes HTML:`, before.join(" "));
    expect(before).toEqual(
      expect.arrayContaining([
        "Element.prototype.innerHTML",
        "ShadowRoot.prototype.setHTMLUnsafe",
        "Document.parseHTMLUnsafe",
        // So far only Chromium lets a text or a comment put HTML beside itself.
        ...(browserName === "chromium" ? ["CharacterData.prototype.afterHTMLUnsafe"] : []),
      ]),
    );
    expect(await namesLeft([])).toEqual([]);
  });

  test("a search finds nothing else that gets out or makes an element, whatever it is called", async ({
    visitor,
    browserName,
  }) => {
    const search = async (without: Options["without"] & object, room: number) => {
      const { page, frame, served } = await open(visitor, { without, tools: [] });
      const listener = await listen();
      count += 1;
      const zone = `search${count}x${Date.now().toString(36)}.${ZONE}`;
      // A name tells which try it was, even if only a connection arrives.
      const address = HEARS_NAMES ? `http://c#.${zone}/` : `http://127.0.0.1:${listener.port}/c#/`;
      const { tried, made, things } = await frame.evaluate(tryEverything, {
        address,
        language: LANGUAGE,
        room,
      });
      await sleep(2000);
      const heard = HEARS_NAMES
        ? (names?.heard ?? []).filter((line) => line.endsWith(zone))
        : listener.heard;
      const which = heard.map((line) => tried[Number(/\bc(\d+)[./]/.exec(line)?.[1])] ?? line);
      await page.close();
      served.close();
      listener.close();
      return { tries: tried.length, things, made, heard: [...new Set(which)].sort() };
    };
    // The sandbox stays, or the search would take the frame out of its page.
    const bare = await search(["policy", "headers", "switch-off", "self-check"], SOME_ROOM);
    console.log(`${browserName}, found without the lock:`, JSON.stringify(bare));
    expect(bare.made).toEqual(
      expect.arrayContaining([
        "Document.createElement",
        "Range.createContextualFragment",
        // Of a text and a comment. So far only Chromium has it.
        ...(browserName === "chromium" ? ["CharacterData.afterHTMLUnsafe"] : []),
      ]),
    );
    expect(bare.heard).toEqual(
      expect.arrayContaining(["Element.innerHTML", "background of body", "window.fetch"]),
    );
    const locked = await search(["headers"], ROOM);
    const { tries, things } = locked;
    console.log(`${browserName}, with the lock: ${tries} tries on ${things} things`);
    expect(tries).toBeGreaterThan(50_000);
    // Otherwise it stopped before it had looked at all that it met.
    expect(things).toBeLessThan(ROOM);
    expect(locked).toEqual({ tries, things, made: [], heard: [] });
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
    const expected = IN_TOOL.filter(({ notIn = [], notInTool = [] }) =>
      [...notIn, ...notInTool].includes(browserName),
    );
    expect(silent.sort()).toEqual(namesOf(expected).sort());
  });

  for (const [name, without] of [
    ["none of them gets out of the page as it should be sent", []],
    ["none gets out if the host sends no headers", ["headers"]],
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

test("a tool finds nothing but plain JavaScript where it runs", async ({ visitor }) => {
  const { page, frame, served } = await open(visitor, { tools: hostile("finder") });
  const answer = frame.locator("[data-tool=finder] [data-field=counterparty] .value");
  // start.ts leaves the first of these there and puts the other two there.
  await frame.locator("textarea").fill([...LANGUAGE, "TextEncoder console crypto"].join(" "));
  await expect(answer).toHaveText("nothing else");
  // It does look.
  await frame.locator("textarea").fill([...LANGUAGE, "console"].join(" "));
  await expect(answer).toHaveText(/^(?:TextEncoder crypto|crypto TextEncoder)$/);
  await page.close();
  served.close();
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

test("the frame says nothing but one word and heights", async ({ visitor }) => {
  const { page, frame, served } = await open(visitor, {}, (page) =>
    page.addInitScript(() => {
      const said: unknown[] = [];
      Object.assign(globalThis, { said });
      addEventListener("message", ({ data }) => said.push(data));
    }),
  );
  await frame.locator("textarea").fill("Rs.90.00 debited from A/c XX4521 to ASHA STORES\n\n\n\n\n");
  await frame.locator("#sender").fill("VM-HDFCBK-T");
  await expect(frame.locator("[data-tool=naive]")).toContainText("Rs 90");
  await sleep(300);
  const said = await page.evaluate(() => (globalThis as unknown as { said: unknown[] }).said);
  expect(said.filter((one) => one === "ready")).toHaveLength(1);
  const others = said.filter((one) => one !== "ready");
  expect(others.length).toBeGreaterThan(1);
  for (const one of others) expect(Number.isInteger(one)).toBe(true);
  await page.close();
  served.close();
});

test.describe("if a part of the lock is lost on the way", () => {
  /** What the box shows if it takes no message. */
  async function expectNoMessage(page: Page, why: string) {
    const frame = page.frameLocator("iframe");
    await expect(frame.getByText("isn't locked, so it takes no message")).toContainText(why);
    await expect(frame.locator("textarea")).toBeHidden();
    await expect(page.locator("html[data-ready]")).toHaveCount(0);
  }

  for (const [name, without, why] of [
    ["the policy", ["policy", "headers"], "the frame has no policy"],
    ["the sandbox", ["sandbox"], "the frame isn't cut off from its page"],
  ] as const) {
    test(`without ${name} the page takes no message`, async ({ visitor }) => {
      const served = await serve(await buildPage({ without }));
      const page = await visitor.newPage();
      await goTo(page, served.url);
      await expectNoMessage(page, why);
      await page.close();
      served.close();
    });
  }

  test("a browser that keeps one door open gets no message", async ({ visitor }) => {
    const first = plant(() => {
      Object.defineProperty(globalThis, "fetch", { value: fetch, configurable: false });
    });
    const served = await serve(await buildPage({ tools: [], first }));
    const page = await visitor.newPage();
    await goTo(page, served.url);
    await expectNoMessage(page, "this browser keeps fetch");
    await page.close();
    served.close();
  });

  test("neither does a tool if the browser keeps something within its reach", async ({
    visitor,
  }) => {
    const first = plant(() => {
      const keep = `Object.defineProperty(globalThis, "fetch", { value: fetch, configurable: false });`;
      // The box makes the code of each worker into a file.
      globalThis.Blob = class extends Blob {
        constructor(parts: BlobPart[] = [], options?: BlobPropertyBag) {
          super([keep, ...parts], options);
        }
      };
    });
    const { page, frame, served } = await open(visitor, { tools: hostile("finder"), first });
    await expect(frame.locator("[data-tool=finder]")).toContainText(
      "this browser keeps fetch within a tool's reach",
    );
    await expect(frame.locator("[data-tool=finder]")).not.toContainText("nothing else");
    await page.close();
    served.close();
  });
});

/**
 * Checks a hosted copy against the page as it is built here: SITE_URL=https://… npx playwright test live
 *
 * For a copy behind Vercel's sign-in, VERCEL_AUTOMATION_BYPASS_SECRET lets the test in. It is never printed, so tracing stays
 * off and errors of requests that carry it are replaced.
 */
import { createHash } from "node:crypto";
import type { BrowserContext, Frame, Page } from "@playwright/test";
import { type Page as Built, buildPage } from "../build.ts";
import { BYPASS_HEADER, checkSite, headerFaults } from "../check-site.ts";
import { serve } from "../serve.ts";
import { listen, listenForNames, ZONE } from "./listen.ts";
import { Demo } from "./open.ts";
import { otherSite } from "./sites.ts";
import { expect, test } from "./visitor.ts";
import { type Browser, WAYS, type Way } from "./ways.ts";

const SITE = process.env.SITE_URL;
const BYPASS = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const origin = () => new URL(SITE ?? "").origin;

test.skip(!SITE, "SITE_URL is not set");
test.use({ trace: "off" });

let built: Promise<Built> | undefined;
const build = () => {
  built ??= buildPage();
  return built;
};
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");

/** Swap the secret for a cookie, which the browser sends to the site alone, also if another site shows it. */
async function letIn(context: BrowserContext): Promise<void> {
  if (!BYPASS) return;
  const headers = { [BYPASS_HEADER]: BYPASS, "x-vercel-set-bypass-cookie": "samesitenone" };
  await context.request.get(origin(), { headers }).catch(() => {
    throw new Error("the sign-in couldn't be passed"); // The error itself would list the headers.
  });
}

const cookieNames = async (context: BrowserContext) =>
  (await context.cookies()).map(({ name }) => name).sort();

test("the host sends the page as it is built, and five headers with it", async ({
  browserName,
}) => {
  test.skip(browserName !== "chromium", "no browser takes part");
  const { problems, added } = await checkSite(origin(), await build(), { bypass: BYPASS });
  console.log(`\nthe host also sends: ${added.join(" | ")}`);
  expect(problems).toEqual([]);
});

test("the browser gets these bytes and headers, and no cookie with them", async ({
  page,
  context,
  browserName,
}) => {
  await letIn(context);
  const before = await cookieNames(context);
  const { html, headers } = await build();
  for (const path of ["/", "/index.html"]) {
    const response = await page.goto(origin() + path);
    if (response === null) throw new Error(`no answer for ${path}`);
    expect(response.status(), path).toBe(200);
    expect(sha256(await response.body()), path).toBe(sha256(html));
    const came = (await response.headersArray()).map(
      ({ name, value }) => [name.toLowerCase(), value] as [string, string],
    );
    // HTTP/2 puts the status among the headers in some browsers, and Firefox adds a note of its own that it was used.
    const own = browserName === "firefox" ? ["x-firefox-spdy"] : [];
    const real = came.filter(([name]) => !name.startsWith(":") && !own.includes(name));
    expect(headerFaults(real, { html, headers }), path).toEqual([]);
  }
  expect(await cookieNames(context)).toEqual(before);
});

/** Written for this test. */
const PAID =
  "Rs.90.00 debited from A/c XX4521 to ASHA STORES on 05-01-26. UPI Ref 12. Avl Bal Rs.700.00";

test("a sample and an own message are read, and nothing is asked of anybody else", async ({
  page,
  context,
}) => {
  await letIn(context);
  const elsewhere: string[] = [];
  const note = (address: string) => {
    const url = new URL(address);
    if (!["data:", "blob:", "about:"].includes(url.protocol) && url.host !== new URL(origin()).host)
      elsewhere.push(url.origin);
  };
  context.on("request", (request) => note(request.url()));
  page.on("websocket", (socket) => note(socket.url()));
  await page.goto(origin());
  await expect(page.locator("html")).toHaveAttribute("data-ready", /.*/, { timeout: 30_000 });
  const demo = new Demo(page, { url: origin(), asked: [], close() {} });
  await demo.settled();
  await demo.choose("Refund, Hinglish");
  await demo.read(PAID);
  await expect(
    demo.frame.locator("[data-field=amountPaise]", { hasText: "Rs 90" }),
  ).not.toHaveCount(0);
  await expect(demo.frame.locator("#no-gap")).toBeVisible();
  await expect(demo.frame.locator("#gap")).toBeHidden();
  // What a host adds to a page asks for its own things a little later.
  await page.waitForTimeout(3000);
  expect(elsewhere).toEqual([]);
});

/** Longer than these ways need once their header is gone. */
const LONG_ENOUGH_MS = 4000;
const HEARS_NAMES = process.env.NAME_SERVER === "ours";
const BY_HEADER = WAYS.filter(
  (way) => way.needsHeader !== undefined && (way.heardBy !== "names" || HEARS_NAMES),
);

interface Tried {
  heard: string[];
  /** The status with which the site answered for the page. */
  status: number | undefined;
}

/**
 * Try one way on the hosted page. With `through`, the answers of the site pass through the test on their way, and `lost` is a
 * header that doesn't get to the browser.
 */
async function attempt(
  visitor: BrowserContext,
  way: Way,
  { through = false, lost }: { through?: boolean; lost?: string } = {},
): Promise<Tried> {
  const ofSite = (url: URL) => url.origin === origin();
  if (through)
    await visitor.route(ofSite, async (route) => {
      const response = await route.fetch();
      // Not every browser reports an answer that was passed through and then not shown.
      if (route.request().isNavigationRequest()) status = response.status();
      const headers = response.headers();
      // The body arrives unpacked here.
      delete headers["content-encoding"];
      delete headers["content-length"];
      if (lost !== undefined) delete headers[lost.toLowerCase()];
      await route.fulfill({ response, headers });
    });
  let status: number | undefined;
  visitor.on("response", (response) => {
    if (response.request().isNavigationRequest() && ofSite(new URL(response.url())))
      status = response.status();
  });
  const listener = await listen();
  const names = way.heardBy === "names" ? await listenForNames() : undefined;
  const id = `secret${Date.now().toString(36)}`;
  const target = {
    address: `127.0.0.1:${listener.port}`,
    home: origin(),
    name: `way.${id}.${ZONE}`,
    secret: id,
    rel: way.rel ?? "",
  };
  const other =
    way.heardBy === "opener" || way.heardBy === "framer"
      ? await serve({ html: otherSite(way.heardBy, `${origin()}/`), headers: {} })
      : undefined;
  const heard = () => {
    if (names) return names.heard.filter((line) => line.endsWith(target.name));
    if (other) return other.asked.filter((line) => line.endsWith(target.secret));
    return listener.heard;
  };
  const first = await visitor.newPage();
  const pages: Page[] = [first];
  try {
    let outer: Frame | undefined = first.mainFrame();
    // By another name of this computer. For the browser that is another site.
    await first.goto(other ? other.url.replace("127.0.0.1", "localhost") : origin());
    if (way.heardBy === "opener") {
      const opened = first.waitForEvent("popup");
      await first.click("button");
      const page = await opened;
      pages.push(page);
      outer = page.mainFrame();
    } else if (way.heardBy === "framer") outer = first.mainFrame().childFrames()[0];
    const isShown = await outer
      ?.locator("html[data-ready]")
      .waitFor({ state: "attached", timeout: 15_000 })
      .then(
        () => true,
        () => false,
      );
    const frame = isShown ? outer?.childFrames()[0] : undefined;
    if (frame !== undefined) {
      // Some ways are open only right after a person did something.
      await frame.locator("textarea").click();
      // It doesn't answer if it leaves the page.
      void frame.evaluate(way.run, target).catch(() => {});
    } else if (way.heardBy !== "framer") throw new Error("the page didn't arrive");
    for (let waited = 0; waited < LONG_ENOUGH_MS && heard().length === 0; waited += 50)
      await first.waitForTimeout(50);
    return { heard: [...heard()], status };
  } finally {
    for (const page of pages) await page.close();
    await visitor.unrouteAll({ behavior: "ignoreErrors" });
    visitor.removeAllListeners("response");
    listener.close();
    names?.close();
    other?.close();
  }
}

test.describe("a way that only a header closes", () => {
  test.beforeEach(async ({ visitor, browserName }) => {
    test.setTimeout(120_000);
    // Otherwise Chromium may hold back a public page from this computer, and the listeners would hear nothing for that reason.
    if (browserName === "chromium") await visitor.grantPermissions(["local-network-access"]);
    await letIn(visitor);
  });

  for (const way of BY_HEADER) {
    const { name, in: browsers } = way.needsHeader as { name: string; in: Browser[] };
    test(`${way.name}: shut as hosted, open without ${name}`, async ({ visitor, browserName }) => {
      test.skip(!browsers.includes(browserName), "shut there without the header");
      const asHosted = await attempt(visitor, way);
      expect(asHosted.heard).toEqual([]);
      // 304 says that the copy the browser already has is still the page.
      expect([200, 304]).toContain(asHosted.status);
      // WebKit doesn't apply this header to an answer that a test passes through, so there the next two would say nothing.
      // That its way works without the header is shown against a local server in lock.spec.ts.
      if (browserName === "webkit" && name === "Cross-Origin-Opener-Policy") return;
      // The next two show that the silence means something: the way works from this address, and the one header shuts it.
      const through = await attempt(visitor, way, { through: true });
      expect(through).toEqual({ heard: [], status: 200 });
      const without = await attempt(visitor, way, { through: true, lost: name });
      expect(without.heard).not.toEqual([]);
    });
  }
});

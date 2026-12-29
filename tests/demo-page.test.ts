/** The page as it is built, before a browser sees it: its numbers, its words, and what it may do. */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import { checkPublicText } from "../scripts/public-text.ts";
import { modelBytes } from "../src/bench/extras.ts";
import { devLabels } from "../src/bench/page.ts";
import type { Summary } from "../src/bench/report.ts";
import { labelStatus } from "../src/check/status.ts";
import { tools } from "../src/tools/registry.ts";
import { buildPage, LAYERS } from "../web/build.ts";
import { CLOSED_SINCE, versionOf } from "../web/chromium.ts";
import { type Browser, WAYS, type Way } from "../web/tests/ways.ts";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const summary = JSON.parse(file("results/summary.json")) as Summary;
const { html, headers } = await buildPage();

const unescaped = (text: string) =>
  text.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&amp;", "&");
const inner = unescaped(/ srcdoc="([^"]*)"/.exec(html)?.[1] ?? "");
/** The outer page without the frame that stands in one of its attributes. */
const outer = html.replace(/ srcdoc="[^"]*"/, "");
const withoutCode = (page: string) =>
  page.replace(/<(style|script)>.*?<\/\1>/gs, "").replace(/<!--.*?-->/gs, "");
const words = (page: string) =>
  unescaped(withoutCode(page).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/** The rows of the table: what stands in each cell, and how long the bar is. */
const rows = [...outer.matchAll(/<tr[^>]*>(.*?)<\/tr>/gs)].slice(1).map(([, row = ""]) => ({
  cells: [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map(([, cell = ""]) => words(cell)),
  bar: row.includes('class="part"') ? Number(/d="M0 0h([\d.]+)q([\d.]+)/.exec(row)?.[1]) : 0,
}));

test("every tool stands in the table, with the figures of the results file", () => {
  const seen = rows.map(({ cells: [name = "", ...counts] }) => [name, ...counts]);
  expect(seen).toHaveLength(summary.tools.length + 1);
  for (const { id, label } of summary.tools) {
    const own = seen.filter(([name]) => name?.startsWith(`${label} `));
    // "altslate small" is also the beginning of the shrunk one's name.
    const row = own.find(([name]) => !name?.startsWith(`${label}, `));
    const tally = summary.sets.dev?.groups.all?.tools[id]?.parts["en-hinglish"]?.withSender;
    expect(row?.slice(1), id).toEqual([
      `${tally?.paymentsRight} of ${tally?.payments}`,
      `${tally?.right} of ${tally?.messages}`,
    ]);
  }
});

test("the sentences above the table are true of every tool that they are about", () => {
  const rightOf = (id: string) => {
    const part = summary.sets.dev?.groups.all?.tools[id]?.parts["en-hinglish"];
    return {
      sent: part?.withSender.paymentsRight ?? Number.NaN,
      unsent: part?.withoutSender.paymentsRight ?? Number.NaN,
    };
  };
  const others = tools.filter(({ id }) => id !== "naive");
  expect(others).toHaveLength(4);
  const most = Math.max(...others.map(({ id }) => rightOf(id).sent));
  expect(words(outer)).toContain(
    `Of the payments with their sender, none of the four tools in the box gets more than ${most} right.`,
  );
  const picky = others.filter(({ id }) => summary.tools.find((tool) => tool.id === id)?.knownBanks);
  expect(picky).toHaveLength(3);
  expect(words(outer)).toContain("Three of them refuse banks that they don't know.");
  // Without its sender no message is refused. Whoever gains by that has to be named.
  const gaining = others.filter(({ id }) => rightOf(id).unsent > rightOf(id).sent);
  expect(gaining.map(({ id }) => id)).toEqual(["indian-bank"]);
  const { sent, unsent } = rightOf("indian-bank");
  expect(words(outer)).toContain(
    `Without the sender, indian-bank-sms-parser refuses none and gets ${unsent} right instead of ${sent}. Our dozen lines get ${rightOf("naive").sent}.`,
  );
});

test("the table says of each tool that refuses senders how many of the banks it knows", () => {
  let picky = 0;
  for (const { id, label, knownBanks } of summary.tools) {
    const note = rows.map(({ cells }) => cells[0] ?? "").find((name) => name.startsWith(label));
    const here = summary.sets.dev?.groups.all?.tools[id]?.banksHere;
    if (knownBanks === null) expect(note).not.toContain("banks");
    else {
      picky += 1;
      expect(note).toContain(
        `knows ${here?.known} of the ${(here?.known ?? 0) + (here?.others ?? 0)} banks`,
      );
    }
  }
  expect(picky).toBe(5);
});

test("the table is in order, and shows what it takes to answer the same thing every time", () => {
  const payments = rows.map(({ cells }) => Number(cells[1]?.split(" ")[0]));
  expect(payments).toEqual([...payments].sort((a, b) => b - a));
  const tally = summary.sets.dev?.groups.all?.tools.naive?.parts["en-hinglish"]?.withSender;
  const { messages = 0, payments: all = 0 } = tally ?? {};
  expect(rows.at(-1)?.cells.slice(1)).toEqual([`0 of ${all}`, `${messages - all} of ${messages}`]);
  const longest = rows[0]?.bar ?? 0;
  const [first = 0, second = 0] = payments;
  // The round end belongs to the bar, so the straight part is a little shorter than the value.
  expect((rows[1]?.bar ?? 0) / longest).toBeCloseTo(second / first, 1);
});

test("a tool that doesn't run here says why, and one that does says so", () => {
  const here = new Set(tools.map(({ label }) => label));
  for (const { id, label } of summary.tools) {
    const note = rows.map(({ cells }) => cells[0] ?? "").find((name) => name.startsWith(label));
    expect(note).toContain(here.has(label) ? "in the box above" : "not running here: ");
    const bytes = modelBytes(id);
    if (bytes !== undefined && label !== "altslate small, shrunk by us")
      expect(note).toContain(`${Math.round(bytes / 1e6)} MB`);
  }
});

test("the state of the labels stands in the page in the words of the report", () => {
  const labels = devLabels(labelStatus("dev", { langs: ["en", "hinglish"] }));
  expect(file("results/report.md")).toContain(labels);
  expect(words(outer)).toContain(labels);
  // The frame says it as well, next to the marks on one of our messages.
  expect(inner).toContain(labels);
});

test("no number is typed into the page", () => {
  const typed = ["page/index.html", "frame/index.html"].map(
    (path) => words(file(`web/${path}`)).match(/\S*\d\S*/g) ?? [],
  );
  expect(typed).toEqual([["Apache-2.0,", "4.0."], []]);
});

test("the page tells how many ways out are tried, and each of them is one", () => {
  expect(words(outer)).toContain(`${WAYS.length} ways to get a message out`);
  expect(new Set(WAYS.map(({ name }) => name)).size).toBe(WAYS.length);
  // Nothing is proved by a way that is silent in every browser even without the lock.
  for (const { name, notIn = [] } of WAYS) expect(notIn.length, name).toBeLessThan(3);
});

/** The tables of the documentation with a column for each browser: a row's name and its three cells. */
const byBrowser = new Map(
  [...file("docs/demo.md").matchAll(/^\| ([^|]*?) *\|([^|]*)\|([^|]*)\|([^|]*)\|$/gm)].map(
    ([, name = "", ...cells]) => [name, cells.slice(0, 3).map((cell) => cell.trim())],
  ),
);
const BROWSERS = ["chromium", "firefox", "webkit"] as const;

test("the documentation counts the ways that get out, as the tests in the browsers expect it", () => {
  const demo = file("docs/demo.md").replace(/\s+/g, " ");
  const inBox = WAYS.filter(({ where }) => where !== "tool");
  const inTool = WAYS.filter(({ where }) => where !== "document");
  expect(demo).toContain(`holds ${WAYS.length} ways`);
  expect(file("README.md")).toContain(`tried ${WAYS.length} ways`);
  expect(demo).toContain(
    `${inBox.length} of them can be tried in the box, and ${inTool.length} where a tool runs`,
  );
  const count = (isOpen: (way: Way, browser: Browser) => boolean, ways = inBox) =>
    BROWSERS.map((browser) => String(ways.filter((way) => isOpen(way, browser)).length));
  expect(byBrowser.get("No lock")).toEqual(count(({ notIn = [] }, at) => !notIn.includes(at)));
  expect(byBrowser.get("Sandbox and policy")).toEqual(
    count(({ pastPolicy = [] }, at) => pastPolicy.includes(at)),
  );
  expect(byBrowser.get("And what is switched off in the box")).toEqual(
    count(({ needsHeader }, at) => needsHeader?.in.includes(at) ?? false),
  );
  expect(byBrowser.get("And the headers: the page as it should be sent")).toEqual(["0", "0", "0"]);
  expect(byBrowser.get("From a tool's place, no lock")).toEqual(
    count(({ notIn = [], notInTool = [] }, at) => ![...notIn, ...notInTool].includes(at), inTool),
  );
  expect(byBrowser.get("From a tool's place, the policy alone")).toEqual(["0", "0", "0"]);
});

test("the documentation says of each way what stops it in which browser", () => {
  for (const { name, notIn = [], pastPolicy = [], needsHeader } of WAYS) {
    const wanted = BROWSERS.map((browser) => {
      if (needsHeader?.in.includes(browser)) return "a header";
      if (pastPolicy.includes(browser)) return "switched off";
      return notIn.includes(browser) ? "silent" : "";
    });
    const seen = byBrowser.get(name) ?? ["", "", ""];
    expect({ name, seen }).toEqual({ name, seen: wanted });
    // What is silent without a lock can't get past one, and the headers matter only for what gets that far.
    for (const browser of BROWSERS) {
      expect(notIn.includes(browser) && pastPolicy.includes(browser), name).toBe(false);
      if (needsHeader?.in.includes(browser)) expect(pastPolicy, name).toContain(browser);
    }
  }
  // It names each header that stops one, and the host is told to send it.
  for (const name of new Set(WAYS.flatMap(({ needsHeader }) => needsHeader?.name ?? []))) {
    expect(file("docs/demo.md")).toContain(`\`${name}\``);
    expect(Object.keys(headers)).toContain(name);
  }
});

test("nobody is promised more than we know", () => {
  const readme = file("README.md");
  const texts = [
    words(outer),
    / name="description" content="([^"]*)"/s.exec(outer.replace(/\s+/g, " "))?.[1],
  ]
    .concat([words(inner), file("docs/demo.md"), readme])
    .map((text = "") => text.replace(/\s+/g, " "));
  for (const text of texts) {
    expect(text.length).toBeGreaterThan(50);
    expect(text).not.toMatch(
      /no way to (?:connect|send)|nothing (?:can )?(?:gets?|leaves?)\b|(?:can't|cannot|can never) (?:leave|get out)|impossible|guarantee|unbreakable|every way we know|calls (?:all|every)|every (?:function|property)|each way out that we tried|\b(?:100|completely|absolutely) (?:%|safe|secure|private)/i,
    );
  }
  for (const text of [words(outer), file("docs/demo.md").replace(/\s+/g, " ")]) {
    expect(text).toMatch(/built to have no way out/);
    expect(text).toMatch(/We know of none that still gets a message out/);
    // The box looks for one header only.
    expect(text).toMatch(/doesn't notice if (?:just|only) another one is missing/);
  }
});

test("no model brand stands in a heading or on anything that can be used", () => {
  const parts = [outer, inner].flatMap((page) => [
    ...[
      ...withoutCode(page).matchAll(
        /<(h[1-6]|button|label|summary|legend|title)\b[^>]*>(.*?)<\/\1>/gs,
      ),
    ].map(([, , text = ""]) => words(text)),
    ...[...page.matchAll(/ (?:content|placeholder|title|aria-label)="([^"]*)"/g)].map(
      ([, text = ""]) => text,
    ),
  ]);
  expect(parts.length).toBeGreaterThan(10);
  for (const text of [...parts, ...tools.map(({ label }) => label)])
    expect(checkPublicText("page.html", `<h1>${text}</h1>\n`, "generated")).toEqual([]);
  expect(checkPublicText("page.html", withoutCode(outer), "generated")).toEqual([]);
});

test("everybody whose work is in the page is named, with the whole licence", () => {
  for (const name of readdirSync(new URL("../src/tools/vendor/", import.meta.url))) {
    if (!name.endsWith(".js")) continue;
    const licence = file(`src/tools/vendor/${name}`).split("*/")[0] ?? "";
    const holder = /^Copyright .*$/m.exec(licence)?.[0] ?? "no copyright line";
    expect(words(outer)).toContain(holder);
  }
  expect(words(outer).match(/to any person obtaining a copy of this software/g)).toHaveLength(4);
  expect(words(outer).match(/THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY/g)).toHaveLength(4);
  expect(words(outer).match(/SIL OPEN FONT LICENSE Version 1\.1/g)).toHaveLength(2);
});

test("neither part of the page loads anything", () => {
  for (const page of [outer, inner]) {
    const tags = withoutCode(page);
    expect(tags).not.toMatch(/<(?:img|script|object|embed|video|audio|source|base|form)\b/i);
    expect(tags).not.toMatch(/\bsrc=/i);
    // Links are for people to click on. Everything else that has an address holds it as data.
    for (const [, tag, url] of tags.matchAll(/<(\w+)\b[^>]*?\bhref="([^"]*)"/g))
      if (tag !== "a") expect(url).toMatch(/^data:/);
    const styles = [...page.matchAll(/<style>(.*?)<\/style>/gs)].map(([, style]) => style).join("");
    for (const [, url] of styles.matchAll(/url\("?([^")]*)/g)) expect(url).toMatch(/^data:/);
    expect(styles).not.toContain("@import");
  }
  expect(inner).not.toMatch(/<a\b/);
});

test("the box asks the browser's own helpers to stay out, because some of them work on a server", () => {
  expect(/<html\b[^>]*>/.exec(inner)?.[0]).toContain('translate="no"');
  const fields = withoutCode(inner).match(/<(?:input|textarea)\b[^>]*>/g) ?? [];
  expect(fields).toHaveLength(2);
  for (const field of fields)
    for (const [name, value] of [
      ["autocomplete", "off"],
      ["spellcheck", "false"],
      ["writingsuggestions", "false"],
    ])
      expect(field).toContain(`${name}="${value}"`);
});

test("the frame is in the sandbox, and no policy names an address", () => {
  expect(withoutCode(outer).match(/<iframe\b[^>]*>/g)).toHaveLength(1);
  expect(outer.match(/ sandbox="[^"]*"/g)).toEqual([' sandbox="allow-scripts"']);
  const policies = [outer, inner].map((page) =>
    unescaped(/http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(page)?.[1] ?? ""),
  );
  for (const policy of [...policies, headers["Content-Security-Policy"] ?? ""]) {
    const [first, ...others] = policy.split("; ");
    expect(first).toBe("default-src 'none'");
    const sources = others.flatMap((directive) => directive.split(" ").slice(1));
    expect(sources.length).toBeGreaterThan(5);
    for (const source of sources) expect(source).toMatch(/^(?:'none'|'sha256-[^']+'|blob:|data:)$/);
    // The first line doesn't cover these three.
    for (const directive of ["base-uri", "form-action", "frame-src"])
      expect(others).toContain(`${directive} 'none'`);
  }
});

test("the host is told all five headers, for every address", async () => {
  expect(Object.keys(headers).sort()).toEqual([
    "Connection-Allowlist",
    "Content-Security-Policy",
    "Cross-Origin-Opener-Policy",
    "Referrer-Policy",
    "X-Content-Type-Options",
  ]);
  expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
  expect(headers["Referrer-Policy"]).toBe("no-referrer");
  expect(headers["X-Content-Type-Options"]).toBe("nosniff");
  // No page can say this by itself. The box looks for it to see whether the headers came.
  expect(headers["Content-Security-Policy"]?.split("; ")).toContain("frame-ancestors 'none'");
  for (const page of [outer, inner]) expect(withoutCode(page)).not.toContain("frame-ancestors");
});

test("the box warns in every Chromium before the version that knows `Connection-Allowlist`", () => {
  const versions = {
    // The first that knows it, and the last that doesn't, here an Edge.
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Safari/537.36": 152,
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/151.0.0.0 Safari/537.36 Edg/151.0.0.0": 151,
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0": null,
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/161.0.0.0 Mobile/15E148 Safari/604.1":
      null,
  };
  for (const [userAgent, version] of Object.entries(versions))
    expect(versionOf(userAgent)).toBe(version);
  expect(CLOSED_SINCE).toBe(152);
  expect(words(inner)).toContain("Browsers built on Chromium 152 or later close it.");
});

test("the host is told to allow the sites that the page links to, and no other", () => {
  const links = [...outer.matchAll(/<a\b[^>]*?href="(https?:[^"]*)"/g)].map(([, url = ""]) => url);
  expect(links.length).toBeGreaterThan(5);
  const sites = [...new Set(links.map((url) => new URL(url).origin))].sort();
  expect(headers["Connection-Allowlist"]).toBe(`(${sites.map((site) => `"${site}/*"`).join(" ")})`);
  for (const site of sites) expect(site).toMatch(/^https:/);
});

test("what a test leaves out is there in the page that people get", async () => {
  for (const layer of LAYERS) {
    const without = await buildPage({ without: [layer] });
    expect({ layer, same: without.html === html && without.headers === headers }).toEqual({
      layer,
      same: false,
    });
  }
});

test("the build gives the same file each time, and prints the hash to compare it with what a server sends", () => {
  const root = join(import.meta.dirname, "..");
  mkdirSync(join(root, ".cache"), { recursive: true });
  const folder = mkdtempSync(join(root, ".cache", "built-page-"));
  try {
    const said = execFileSync(process.execPath, [join(root, "web", "build.ts"), folder], {
      encoding: "utf8",
    });
    const built = readFileSync(join(folder, "index.html"), "utf8");
    // Not `toBe(html)`, which would print the whole page if it failed.
    expect(built === html).toBe(true);
    expect(said).toContain(createHash("sha256").update(built).digest("hex"));
    // This is where the host takes the headers from.
    const host = JSON.parse(readFileSync(join(folder, "vercel.json"), "utf8")) as {
      headers: { source: string; headers: { key: string; value: string }[] }[];
    };
    expect(host.headers.map(({ source }) => source)).toEqual(["/(.*)"]);
    const told = host.headers.flatMap((rule) => rule.headers.map(({ key, value }) => [key, value]));
    expect(Object.fromEntries(told)).toEqual(headers);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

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
import { WAYS } from "../web/tests/ways.ts";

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

test("the sentence above the table is true of every tool that it is about", () => {
  const right = tools
    .filter(({ id }) => id !== "naive")
    .map(({ id }) => summary.sets.dev?.groups.all?.tools[id]?.parts["en-hinglish"]?.withSender);
  const most = Math.max(...right.map((tally) => tally?.paymentsRight ?? Number.NaN));
  expect(right).toHaveLength(4);
  expect(words(outer)).toContain(
    `None of the four tools in the box gets more than ${most} of the payments right.`,
  );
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

test("the documentation names each way that a browser lacks, and the browser that needs the headers", () => {
  const rows = [...file("docs/demo.md").matchAll(/^\| ([^|]*?) *\|([^|]*)\|([^|]*)\|([^|]*)\|$/gm)];
  const browsers = ["chromium", "firefox", "webkit"] as const;
  for (const { name, notIn = [] } of WAYS) {
    const cells = rows
      .find((row) => row[1] === name)
      ?.slice(2)
      .map((cell) => cell.trim());
    const wanted = browsers.map((browser) => (notIn.includes(browser) ? "silent" : ""));
    expect({ name, cells }).toEqual({ name, cells: notIn.length > 0 ? wanted : undefined });
  }
  expect([...new Set(WAYS.flatMap(({ needsHeaders = [] }) => needsHeaders))]).toEqual(["chromium"]);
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
  expect(outer).toContain(' sandbox="allow-scripts"');
  const policies = [outer, inner].map((page) =>
    unescaped(/http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(page)?.[1] ?? ""),
  );
  for (const policy of [...policies, headers["Content-Security-Policy"] ?? ""]) {
    const [first, ...others] = policy.split("; ");
    expect(first).toBe("default-src 'none'");
    const sources = others.flatMap((directive) => directive.split(" ").slice(1));
    expect(sources.length).toBeGreaterThan(5);
    for (const source of sources) expect(source).toMatch(/^(?:'none'|'sha256-[^']+'|blob:|data:)$/);
  }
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
  } finally {
    rmSync(folder, { recursive: true });
  }
});

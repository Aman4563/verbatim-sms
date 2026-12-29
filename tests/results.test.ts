/** What the pages say about the results, compared with results/. The report itself is checked by `npm run report`. */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import { DRAWN } from "../src/bench/draw.ts";
import { CORRECTED, changedSince } from "../src/bench/page.ts";
import { countAll, loadResults, MAIN_PART, type Summary, type Tally } from "../src/bench/report.ts";
import { codeHash, type Manifest } from "../src/bench/run.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { PENNYWISE_WAYS, SMSLEDGER_PATTERNS } from "../src/bench/why.ts";
import type { Message } from "../src/core/types.ts";
import { COPIED } from "../src/messages/overlap.ts";
import { BANKS } from "../src/messages/values.ts";
import { createParser } from "../src/tools/vendor/indian-bank-sms-parser.js";
import { parser } from "../src/tools/vendor/smsledger.js";
import { FIRST_CHECK } from "./fixtures/pennywise.ts";

const summary: Summary = JSON.parse(readFileSync("results/summary.json", "utf8"));
const method = readFileSync("docs/method.md", "utf8");
const flat = method.replace(/\s+/g, " ");
const labelOf = (id: string) => summary.tools.find((tool) => tool.id === id)?.label ?? "";

/** What a tool did in one part of a set, or in all sets together, with the sender if nothing else is asked. */
const tallyOf = (
  id: string,
  set: string,
  part = "all",
  way: "withSender" | "withoutSender" = "withSender",
): Tally => {
  const own = summary.sets[set]?.groups.all?.tools[id]?.parts[part]?.[way];
  if (own === undefined) throw new Error(`no results of ${id} on ${set}`);
  return own;
};
const sum = (id: string, sets: string[], of: (tally: Tally) => number) =>
  sets.reduce((all, set) => all + of(tallyOf(id, set)), 0);
const every = Object.keys(summary.sets);
const outside = every.filter((set) => set !== "dev");

describe("the report and the code that is here now", () => {
  const { runs }: Manifest = JSON.parse(readFileSync("results/manifest.json", "utf8"));
  const report = readFileSync("results/report.md", "utf8");
  const measured = Object.fromEntries(
    ENTRIES.map((entry) => {
      const version = runs.dev?.[entry.info.id]?.code ?? "";
      return [entry.info.id, { version, hasChanged: version !== codeHash(entry) }];
    }),
  );
  test("it names the version of the code that each tool was measured with", () => {
    const list = report.slice(report.indexOf("\n## The tools\n")).split("\n");
    for (const { id, label } of summary.tools) {
      const line = list.find(
        (one) => one.startsWith(`- **${label}**`) || one.startsWith(`- **[${label}](`),
      );
      expect(line, id).toContain(`Code: \`${measured[id]?.version.slice(0, 8)}\`.`);
    }
  });
  test("if a tool's code has changed since, a sentence under every table says so, and otherwise none does", () => {
    const expected = changedSince(summary.tools, measured);
    const under = report
      .split("\n\n")
      .flatMap((part, i, parts) => (part.startsWith("| ") ? [parts[i + 2] ?? ""] : []));
    expect(under.length).toBeGreaterThan(20);
    const said = under.filter((text) => /^The code for .+ changed since /.test(text));
    const hint = "npm run report writes the page again, without a new run";
    expect(said, hint).toEqual(under.flatMap(() => expected));
  });
});

describe("the page on the method gives the figures of the corrected tools", () => {
  const start = method.indexOf("### What we changed after the first results");
  const part = method.slice(start, method.indexOf("\n### ", start + 1));
  const cellsOf = (id: string) => {
    const row = part.split("\n").find((line) => line.startsWith(`| ${labelOf(id)} `));
    return row?.split("|").map((cell) => cell.trim()) ?? [];
  };
  test("the later ones from the results", () => {
    for (const id of CORRECTED) {
      const right = sum(id, every, (tally) => tally.right);
      expect(cellsOf(id)[3], id).toBe(right.toLocaleString("en"));
      expect(cellsOf(id)[5], id).toBe(String(tallyOf(id, "dev", MAIN_PART).right));
    }
  });

  // GitHub deletes the files of the first run, so its counts are kept here.
  type Counts = Pick<Tally, "messages" | "payments" | "right" | "paymentsRight" | "fields">;
  type Parts = Record<"sets" | "languages" | "letters", Record<string, Counts>>;
  const first: { tools: Record<string, Parts> } = JSON.parse(
    readFileSync("data/first-run.json", "utf8"),
  );
  const partsOf = (id: string): Parts => {
    const parts = first.tools[id];
    if (parts === undefined) throw new Error(`no counts of ${id}`);
    return parts;
  };
  const added = (parts: Record<string, Counts>) =>
    (["messages", "payments", "right", "paymentsRight"] as const).map((key) =>
      Object.values(parts).reduce((all, counts) => all + counts[key], 0),
    );
  const atFirst = (id: string) => added(partsOf(id).sets)[2] ?? 0;
  test("the earlier ones from the counts of the first run", () => {
    expect(Object.keys(first.tools)).toEqual([...CORRECTED]);
    for (const id of CORRECTED) {
      expect(cellsOf(id)[2], id).toBe(atFirst(id).toLocaleString("en"));
      expect(cellsOf(id)[4], id).toBe(String(partsOf(id).languages[MAIN_PART]?.right));
    }
    const now = (id: string) => sum(id, every, (tally) => tally.right);
    const { hindi, tamil, others } = partsOf("indicfin").letters;
    if (!hindi || !tamil || !others) throw new Error("the letters are missing");
    expect(flat).toContain(`reads ${atFirst("indicfin") - now("indicfin")} fewer right than with`);
    expect(flat).toContain(
      `Of the ${hindi.messages + tamil.messages} messages with Hindi or Tamil letters it now reads ${now("indicfin") - others.right} right, and before it was ${hindi.right + tamil.right}. Of all others it reads ${others.right} right, as before.`,
    );
    const lost = (atFirst("altslate") - atFirst("altslate-shrunk")) / 21.17;
    expect(flat).toContain(`Before it was ${lost.toFixed(1)}, and 1 is allowed.`);
  });
  test("and these counts fit together, and are of the same messages", () => {
    for (const id of CORRECTED) {
      const { sets, languages, letters } = partsOf(id);
      expect(Object.keys(sets), id).toEqual(every);
      for (const [set, { messages, payments }] of Object.entries(sets))
        expect({ messages, payments }, id).toMatchObject({
          messages: tallyOf(id, set).messages,
          payments: tallyOf(id, set).payments,
        });
      expect(added(letters), id).toEqual(added(sets));
      expect(added(languages), id).toEqual(added({ dev: sets.dev as Counts }));
    }
  });
});

test("the report says who read wrong answers, and links to what came out", () => {
  const report = readFileSync("results/report.md", "utf8");
  expect(report).toContain("AI, not a person, read 20 wrong answers of each tool except our own");
  expect(report).toContain("](../docs/method.md#which-wrong-answers-we-look-at)");
  expect(method).toContain("\n### Which wrong answers we look at\n");
  const read = summary.tools.filter(({ id }) => id !== "naive").length * DRAWN;
  expect(flat).toContain(`has read ${read} wrong answers one by one: ${DRAWN} for each tool`);
});

test("the report links to the page of every tool that isn't ours", () => {
  const report = readFileSync("results/report.md", "utf8");
  for (const { id, label } of summary.tools.filter((tool) => tool.id !== "naive"))
    expect(report, id).toContain(`- **[${label}](https://`);
});

test("smsledger covers as little as the page on the method says", () => {
  const { templates } = parser as unknown as { templates: { def: { patterns: unknown[] } }[] };
  const patterns = templates.reduce((all, { def }) => all + def.patterns.length, 0);
  expect(SMSLEDGER_PATTERNS).toBe(patterns);
  expect(flat).toContain(`follows one of its ${patterns} patterns for four banks`);
  expect(flat).toContain(`none of our ${tallyOf("smsledger", "dev").payments} payments does`);
  expect(tallyOf("smsledger", "dev").readAsPayment).toBe(0);
  const seen = sum("smsledger", outside, (tally) => tally.readAsPayment);
  const payments = sum("smsledger", outside, (tally) => tally.payments);
  expect(sum("smsledger", outside, (tally) => tally.paymentsRight)).toBe(seen);
  expect(flat).toContain(
    `It recognises ${seen} of the ${payments} payments by other people, all of them right in all four fields.`,
  );
  expect(sum("smsledger", every, (tally) => tally.falsePayments)).toBe(0);
});

describe("the part on why some tools score so low", () => {
  const report = readFileSync("results/report.md", "utf8");
  const part = report.slice(
    report.indexOf("\n### Why some of these are so low\n"),
    report.indexOf("\n### Looser rules"),
  );
  const set = loadResults("results").sets.dev;
  const messages = new Map(
    readFileSync("data/dev.jsonl", "utf8")
      .trimEnd()
      .split("\n")
      .map((line) => JSON.parse(line) as Message)
      .map((message) => [message.id, message]),
  );
  /** Our payments in English and Hinglish from the banks that a tool knows, and whether it took each for one. */
  const paymentsOf = (id: string) => {
    const banks = summary.tools.find((tool) => tool.id === id)?.knownBanks ?? [];
    const index = set?.index.filter(
      ({ payment, lang, bank = "" }) => payment && lang !== "hi" && banks.includes(bank),
    );
    return countAll(index ?? [], set?.outcomes[id] ?? [], { label: "guide", withSender: true }).map(
      ({ item, counted }) => ({
        message: messages.get(item.id) as Message,
        isRead: ["right", "wrong"].includes(counted?.outcome.fields.direction ?? ""),
      }),
    );
  };
  test("has a reason for each of the five, so none was left out because the results say something else", () => {
    const named = [...part.matchAll(/^- \*\*([^*]+)\*\* /gm)].map(([, name]) => name);
    expect(named).toEqual([
      "smsledger",
      "indian-bank-sms-parser",
      "omoi-sms-parser",
      "PennyWise",
      "transaction-sms-parser",
    ]);
  });
  test("indian-bank-sms-parser itself says that it reads none of its banks' payments with their own rules", async () => {
    const own = createParser({ requireKnownSender: true });
    const payments = paymentsOf("indian-bank");
    expect(part).toContain(`The remaining ${payments.length} have no wording that it knows.`);
    for (const { message, isRead } of payments) {
      const answer = await own.parse(message.text, message.sender, 0);
      // Our types of the tool leave this one out, because the adapter doesn't use it yet.
      const { status, generic } = answer as typeof answer & { generic: boolean };
      // What it reads, it reads with its general rules.
      expect({ isRead: status === "parsed", generic }, message.id).toEqual({
        isRead,
        generic: isRead,
      });
    }
  });
  test("most payments that PennyWise doesn't take for one have none of the words of its first check", () => {
    const unread = paymentsOf("pennywise").filter(({ isRead }) => !isRead);
    const without = unread.filter(
      ({ message }) => !FIRST_CHECK.some((word) => message.text.toLowerCase().includes(word)),
    );
    // 105 of 112.
    expect(without.length / unread.length).toBeGreaterThan(0.5);
    for (const word of ["debited", "spent"]) expect(FIRST_CHECK).toContain(word);
  });
  test("our messages are as unlike the tools' files as the page on their making says", () => {
    const made = readFileSync("docs/provenance.md", "utf8");
    expect(made).toContain(
      `no message may share ${COPIED} or more real words in a row with a public file`,
    );
    expect(part).toContain(`never share ${COPIED} words in a row with their files`);
  });
});

test("PennyWise's two ways to read without a sender: what we publish is what the results give", () => {
  const { ours, ourPayments, otherPayments } = PENNYWISE_WAYS;
  const own = tallyOf("pennywise", "dev", MAIN_PART, "withoutSender");
  const others = outside.map((set) => tallyOf("pennywise", set, "all", "withoutSender"));
  const all = (of: (tally: Tally) => number) => others.reduce((n, tally) => n + of(tally), 0);
  // After another run or a change of labels, count the other way again: tests/docker/pennywise-ways.test.ts.
  expect(ours).toMatchObject({ messages: own.messages, asPublished: own.right });
  expect(ourPayments).toMatchObject({ messages: own.payments, asPublished: own.paymentsRight });
  expect(otherPayments).toMatchObject({
    messages: all(({ payments }) => payments),
    asPublished: all(({ paymentsRight }) => paymentsRight),
  });
  const start = method.indexOf("\n### PennyWise without a sender\n");
  const rows = method
    .slice(start, method.indexOf("\n### ", start + 1))
    .split("\n")
    .filter((line) => line.startsWith("| "))
    .slice(2)
    .map((line) => line.match(/\d+/g)?.map(Number));
  expect(rows).toEqual([ours, ourPayments, otherPayments].map((way) => Object.values(way)));
  const report = readFileSync("results/report.md", "utf8");
  expect(report).toContain(
    `That way it would get ${ours.asAndroid} of ${ours.messages} right and not ${ours.asPublished}.`,
  );
});

test("the README has a place for the answer and for the table, which the report fills", () => {
  const places = [...readFileSync("README.md", "utf8").matchAll(/<!-- results:(\w+) -->/g)];
  expect(places.map(([, name]) => name)).toEqual(["answer", "table"]);
});

test("the page on the method says how many of the banks our messages name", () => {
  for (const { id, knownBanks } of summary.tools) {
    const here = summary.sets.dev?.groups.all?.tools[id]?.banksHere;
    expect(here === undefined, id).toBe(knownBanks === null);
    if (here)
      expect(flat).toContain(`Only ${here.known + here.others} of the ${BANKS.length} banks`);
  }
});

test("every link from one page to a heading leads to one", () => {
  const docs = readdirSync("docs").filter((name) => name.endsWith(".md"));
  const pages = [
    ...["README.md", "CONTRIBUTING.md", "labels/README.md", "results/report.md"],
    ...docs.map((name) => `docs/${name}`),
  ];
  /** As GitHub makes them: a second heading with the same words gets a number. */
  const anchorsOf = (path: string) => {
    const seen = new Map<string, number>();
    const headings = [...readFileSync(path, "utf8").matchAll(/^#{1,6} (.+)$/gm)];
    return headings.map(([, heading = ""]) => {
      const name = heading
        .toLowerCase()
        .replace(/[^\p{L}\p{N} _-]/gu, "")
        .replaceAll(" ", "-");
      const n = seen.get(name) ?? 0;
      seen.set(name, n + 1);
      return n === 0 ? name : `${name}-${n}`;
    });
  };
  let found = 0;
  for (const page of pages) {
    const links = [...readFileSync(page, "utf8").matchAll(/\]\(([\w./-]*)#([\w-]+)\)/g)];
    found += links.length;
    for (const [, path = "", anchor] of links) {
      const target = path === "" ? page : join(dirname(page), path);
      expect(anchorsOf(target), `${page} to ${target}`).toContain(anchor);
    }
  }
  expect(found).toBeGreaterThan(20);
});

/** What the pages say about the results, compared with results/. The report itself is checked by `npm run report`. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { DRAWN } from "../src/bench/draw.ts";
import { CORRECTED, changedSince } from "../src/bench/page.ts";
import { MAIN_PART, type Summary, type Tally } from "../src/bench/report.ts";
import { codeHash, type Manifest } from "../src/bench/run.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { parser } from "../src/tools/vendor/smsledger.js";

const summary: Summary = JSON.parse(readFileSync("results/summary.json", "utf8"));
const method = readFileSync("docs/method.md", "utf8");
const flat = method.replace(/\s+/g, " ");
const labelOf = (id: string) => summary.tools.find((tool) => tool.id === id)?.label ?? "";

/** What a tool did in one part of a set, or in all sets together, always with the sender. */
const tallyOf = (id: string, set: string, part = "all"): Tally => {
  const own = summary.sets[set]?.groups.all?.tools[id]?.parts[part]?.withSender;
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

test("the strict rule on a name with its ID changes no tool's place, as the page on the method says", () => {
  const now = new Map(
    summary.tools.map(({ id, label }) => [label, tallyOf(id, "dev", MAIN_PART).right]),
  );
  const gains = [...flat.matchAll(/([\w-][\w ,-]*?) (\d+) instead of (\d+)(?=[,.]| and )/g)];
  const named = gains.map(([, name = "", would, is]) => {
    const label = name.replace(/^and /, "").trim();
    const known = {
      "our copy": labelOf("altslate-shrunk"),
      "our own dozen lines": labelOf("naive"),
    }[label];
    return { label: known ?? label, would: Number(would), is: Number(is) };
  });
  expect(named.map(({ label }) => label)).toEqual(
    ["altslate", "altslate-shrunk", "txnparse", "naive"].map(labelOf),
  );
  for (const { label, is } of named) expect(is, label).toBe(now.get(label));
  const would = new Map([...now, ...named.map((one) => [one.label, one.would] as const)]);
  const order = (list: Map<string, number>) =>
    [...list].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).map(([label]) => label);
  expect(order(would)).toEqual(order(now));
  expect(flat).toContain("The order of the tools would stay the same.");
});

test("the report says who read wrong answers, and links to what came out", () => {
  const report = readFileSync("results/report.md", "utf8");
  expect(report).toContain("AI, not a person, read 20 wrong answers of each tool except our own");
  expect(report).toContain("](../docs/method.md#which-wrong-answers-we-look-at)");
  expect(method).toContain("\n### Which wrong answers we look at\n");
  const read = summary.tools.filter(({ id }) => id !== "naive").length * DRAWN;
  expect(flat).toContain(`has read ${read} wrong answers one by one: ${DRAWN} for each tool`);
});

test("the copy would fail its limit without the two strict rules too", () => {
  const right = (id: string) => sum(id, every, (tally) => tally.right);
  const all = sum("altslate", every, (tally) => tally.messages);
  // Counted by reading the wrong answers again: 12 and 2 messages for the original, 12 and 14 for the copy.
  const [original, copy] = [right("altslate") + 14, right("altslate-shrunk") + 26];
  const points = ((original - copy) / all) * 100;
  expect(flat).toContain(
    `would read ${original.toLocaleString("en")} of all ${all.toLocaleString("en")} messages right and our copy ${copy.toLocaleString("en")}`,
  );
  expect(flat).toContain(`would still lose ${points.toFixed(1)} points`);
  expect(points).toBeGreaterThan(1);
});

test("the report links to the page of every tool that isn't ours", () => {
  const report = readFileSync("results/report.md", "utf8");
  for (const { id, label } of summary.tools.filter((tool) => tool.id !== "naive"))
    expect(report, id).toContain(`- **[${label}](https://`);
});

test("smsledger covers as little as the page on the method says", () => {
  const { templates } = parser as unknown as { templates: { def: { patterns: unknown[] } }[] };
  const patterns = templates.reduce((all, { def }) => all + def.patterns.length, 0);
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

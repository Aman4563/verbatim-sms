/** What the pages say about the results, compared with results/. The report itself is checked by `npm run report`. */
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { CORRECTED } from "../src/bench/page.ts";
import { MAIN_PART, type Summary, type Tally } from "../src/bench/report.ts";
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

test("the later figures of the corrected tools are those of the results", () => {
  const start = method.indexOf("### What we changed after the first results");
  const part = method.slice(start, method.indexOf("\n### ", start + 1));
  for (const id of CORRECTED) {
    const row = part.split("\n").find((line) => line.startsWith(`| ${labelOf(id)} `));
    const cells = row?.split("|").map((cell) => cell.trim()) ?? [];
    const right = sum(id, every, (tally) => tally.right);
    expect(cells[3], id).toBe(right.toLocaleString("en"));
    expect(cells[5], id).toBe(String(tallyOf(id, "dev", MAIN_PART).right));
  }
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

import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { countBlocks, withCounts } from "../scripts/doc-counts.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const blocks = countBlocks(DEV_FAMILIES);

test("the counts in the pages are those of the families", () => {
  const pages = ["README.md", "docs/provenance.md"].map((path) =>
    readFileSync(new URL(`../${path}`, import.meta.url), "utf8"),
  );
  for (const page of pages) expect(withCounts(page, blocks)).toBe(page);
  const used = pages.flatMap((page) => [...page.matchAll(/counts:(\w+)/g)].map(([, name]) => name));
  expect(new Set(used)).toEqual(new Set(Object.keys(blocks)));
});

test("how often the sender alone gives the direction, worked out from the messages", () => {
  // The best guess for each: a phone or the invented bank, and otherwise the last letter.
  const groups = new Map<string, string[]>();
  for (const { sender, gold } of build(DEV_FAMILIES, DEV_SEED)) {
    const key = /^\+|EXMPBK/.test(sender) ? "invented" : sender.slice(-1);
    groups.set(key, [...(groups.get(key) ?? []), gold.direction]);
  }
  expect([...groups.keys()].sort()).toEqual(["P", "S", "T", "invented"]);
  const all = [...groups.values()];
  const right = all.map((given) =>
    Math.max(...["debit", "credit", "none"].map((d) => given.filter((x) => x === d).length)),
  );
  const sum = (items: number[]) => items.reduce((a, b) => a + b, 0);
  const share = Math.round((100 * sum(right)) / sum(all.map(({ length }) => length)));
  expect(blocks.sender).toContain(` ${share}% of messages`);
});

test("counts of a small example", () => {
  const [first, second] = [DEV_FAMILIES[0], DEV_FAMILIES[1]];
  if (!first || !second) throw new Error("no families");
  const other = { ...second, root: first.root, lang: "hi" as const };
  const { independent, roots } = countBlocks([first, other]);
  expect(independent).toContain("The 2 wordings count as 1 independent");
  expect(roots).toContain(`\`${first.id}\``);
  expect(roots).toMatch(/All +\| 2 +\| 1 +\|/);
  expect(roots).toContain("The other 0 families");
});

test("a page can't ask for counts that don't exist", () => {
  expect(() => withCounts("<!-- counts:nope -->\n\n<!-- /counts -->", blocks)).toThrow("nope");
});

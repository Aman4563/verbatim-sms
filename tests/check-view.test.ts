/** What the page is told when blocks come again, and at the end. */
import { expect, test, vi } from "vitest";
import { isHindi, nextItem } from "../src/check/queue.ts";
import { giveAnswer, keyOf, replay } from "../src/check/session.ts";
import type { Line, ToCheck, View } from "../src/check/types.ts";
import { viewOf } from "../src/check/view.ts";
import { DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

vi.setConfig({ testTimeout: 30_000 });
const source = { families: DEV_FAMILIES, seed: DEV_SEED };
const set = { split: "dev", source, file: "dev.checks.jsonl" } as const;

/** Go to the end, and keep what the page saw after each answer that finished a block. */
function run(verdictFor: (message: ToCheck) => "right" | "unsure") {
  const log: Line[] = [];
  const blocks: View[] = [];
  const titles = new Set<string>();
  const before = new Set<string | null>();
  for (;;) {
    const { messages, checks } = replay(source, log);
    const item = nextItem(messages, checks);
    if (item === null) return { blocks, titles: [...titles], before, end: viewOf(set, log) };
    if (item.place === 1 || item.message.repeat) {
      const view = viewOf(set, log);
      titles.add(view.item?.title ?? "");
      if (item.message.repeat) before.add(view.item?.before ?? null);
    }
    const verdict = verdictFor(item.message);
    const added = giveAnswer(source, log, { key: keyOf(item), verdict, seconds: 1 }, "2026-12-23");
    if (!Array.isArray(added)) throw new Error("refused");
    log.push(...added);
    if (added.length > 1) blocks.push(viewOf(set, log));
  }
}

test("a reader who misses everything is told so after each repeat, and never that all is done", () => {
  const { blocks, titles, before, end } = run(() => "right");
  expect(blocks.flatMap(({ fellShort }) => fellShort?.name ?? [])).toEqual([
    "English and Hinglish",
    "Hindi",
  ]);
  expect(blocks.filter(({ again }) => again !== null)).toHaveLength(2);
  // Each repeat counts only its own blocks.
  const repeats = titles.filter((title) => title.startsWith("Repeat"));
  const sizes = repeats.map((title) => title.split(" of ")[1]);
  expect(new Set(sizes).size).toBe(2);
  for (const size of new Set(sizes)) {
    expect(sizes.filter((other) => other === size)).toHaveLength(Number(size));
  }
  // An answer of "right" the first time is nothing to point out.
  expect([...before]).toEqual([null]);
  expect(end.finished).toMatchObject({
    isChecked: false,
    parts: [
      { short: ["caught"], seededCaught: 0, isWeak: false },
      { name: "Hindi", short: ["caught"], seededCaught: 0, isWeak: true },
    ],
  });
  expect(blocks.flatMap(({ again }) => (again === null ? [] : again.isWeak))).toEqual([
    false,
    true,
  ]);
});

test("a careful reader ends as checked, with no repeat", () => {
  const { blocks, titles, end } = run((message) => (message.planted ? "unsure" : "right"));
  expect(blocks.every(({ again, fellShort }) => again === null && fellShort === null)).toBe(true);
  expect(titles.every((title) => /^Block \d+ of \d+$/.test(title))).toBe(true);
  expect(titles.at(-1)).toBe(`Block ${titles.length} of ${titles.length}`);
  expect(end.finished).toMatchObject({
    isChecked: true,
    parts: [
      { repeat: null, short: [] },
      { repeat: null, short: [] },
    ],
  });
});

test("what was unsure or fixed the first time is said when it comes again", () => {
  const { before } = run((message) =>
    message.planted ? "right" : message.id.endsWith("-2") ? "unsure" : "right",
  );
  expect(before).toEqual(new Set([null, "unsure"]));
});

test("Hindi alone can fall short", () => {
  const { blocks, end } = run((m) => (m.planted && !isHindi(m) ? "unsure" : "right"));
  expect(blocks.flatMap(({ fellShort }) => fellShort?.name ?? [])).toEqual(["Hindi"]);
  expect(end.finished?.isChecked).toBe(false);
});

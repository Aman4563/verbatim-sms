/** The six messages that the page offers. They are chosen by their labels alone, and no tool has a say in it. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import type { Message } from "../src/core/types.ts";
import { GROUPS, pickSamples } from "../web/samples.ts";

const dev = readFileSync(new URL("../data/dev.jsonl", import.meta.url), "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);

const hash = (id: string) => createHash("sha256").update(id).digest("hex");
const hasAll = ({ gold }: Message) =>
  gold.amountPaise !== null && gold.accountTail.length > 0 && gold.counterparty.length > 0;

test("two in each language: one payment and one message without a payment", () => {
  const picked = pickSamples(dev);
  expect(picked.map(({ lang, gold }) => [lang, gold.direction])).toEqual([
    ["en", "debit"],
    ["en", "none"],
    ["hinglish", "credit"],
    ["hinglish", "none"],
    ["hi", "debit"],
    ["hi", "none"],
  ]);
});

test("each is of another kind, and one is a warning about fraud", () => {
  const kinds = pickSamples(dev).map(({ kind }) => kind);
  expect(new Set(kinds).size).toBe(GROUPS.length);
  expect(kinds.filter((kind) => kind === "fraud-warning")).toHaveLength(1);
});

test("a payment has all four fields, so there is something to read in each", () => {
  for (const message of pickSamples(dev)) {
    if (message.gold.direction !== "none") expect(hasAll(message), message.id).toBe(true);
  }
});

test("in its group it is the one whose ID has the lowest SHA-256, so nobody picks it", () => {
  const picked = pickSamples(dev);
  const taken = new Set<string>();
  for (const { id, lang, kind, gold } of picked) {
    const isPayment = gold.direction !== "none";
    const rivals = dev.filter(
      (other) =>
        other.lang === lang &&
        other.gold.direction === gold.direction &&
        !taken.has(other.kind) &&
        (isPayment
          ? hasAll(other)
          : (other.kind === "fraud-warning") === (kind === "fraud-warning")),
    );
    expect(rivals.length).toBeGreaterThan(4);
    expect(rivals.map((rival) => hash(rival.id)).sort()[0], id).toBe(hash(id));
    taken.add(kind);
  }
});

test("the order of the file doesn't matter, and neither does anything but the labels", () => {
  const ids = pickSamples(dev).map(({ id }) => id);
  expect(pickSamples(dev.toReversed()).map(({ id }) => id)).toEqual(ids);
  const masked = dev.map((message) => ({ ...message, text: "x", sender: "", bank: "" }));
  expect(pickSamples(masked).map(({ id }) => id)).toEqual(ids);
});

test("a group without a message stops the build", () => {
  expect(() => pickSamples(dev.filter(({ lang }) => lang !== "hi"))).toThrow(/hi/);
});

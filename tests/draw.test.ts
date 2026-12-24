/** Which wrong answers are read: by a rule that nobody can steer, and that was fixed before any result. */
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { DRAWN, drawn, wrongOnOffered } from "../src/bench/draw.ts";
import { benchOutcome } from "../src/bench/outcomes.ts";
import type { Reading } from "../src/core/types.ts";
import { indexed, PAID, payment } from "./fixtures/bench.ts";

const items = (name: string, count: number, root = (i: number) => `${name}-root-${i}`) =>
  Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, root: root(i) }));
const place = (tool: string, id: string) =>
  createHash("sha256").update(`${tool} ${id}`).digest("hex");

describe("20 wrong answers of a tool", () => {
  const own = items("en-upi", 50);
  const outside = items("payment-corpus", 50);
  test("half are our messages, in the order of a hash that anybody can work out", () => {
    const ids = drawn("omoi", { own, outside });
    expect(DRAWN).toBe(20);
    expect(ids).toHaveLength(20);
    const sorted = (list: typeof own) =>
      list
        .map(({ id }) => id)
        .toSorted((a, b) => (place("omoi", a) < place("omoi", b) ? -1 : 1))
        .slice(0, 10);
    expect(ids).toEqual([...sorted(own), ...sorted(outside)]);
  });
  test("the order in which they are given doesn't matter, but the tool does", () => {
    const ids = drawn("omoi", { own, outside });
    expect(drawn("omoi", { own: own.toReversed(), outside: outside.toReversed() })).toEqual(ids);
    expect(drawn("smsledger", { own, outside })).not.toEqual(ids);
  });
  test("a second message with the same root comes after all roots had one", () => {
    const four = items("en-upi", 40, (i) => `root-${i % 4}`);
    const ids = drawn("omoi", { own: four, outside }).slice(0, 10);
    const roots = ids.map((id) => four.find((item) => item.id === id)?.root);
    expect(new Set(roots.slice(0, 4)).size).toBe(4);
  });
  test("if one half has too few, the other fills up, and a tool with fewer gives all", () => {
    const count = (ids: string[]) => ids.filter((id) => id.startsWith("en-upi")).length;
    const few = drawn("omoi", { own: own.slice(0, 3), outside });
    expect([few.length, count(few)]).toEqual([20, 3]);
    const other = drawn("omoi", { own, outside: outside.slice(0, 4) });
    expect([other.length, count(other)]).toEqual([20, 16]);
    expect(drawn("omoi", { own: own.slice(0, 2), outside: [] })).toHaveLength(2);
    expect(drawn("omoi", { own: [], outside: [] })).toEqual([]);
  });
});

test("only a field that the tool offers can be wrong", () => {
  const messages = [payment("a"), payment("b"), payment("c")];
  const noAccount: Reading = { ...PAID, accountTail: null, offered: ["direction", "amountPaise"] };
  const outcomes = [
    [messages[0], noAccount],
    [messages[1], { ...noAccount, amountPaise: 1 }],
    [messages[2], { ...noAccount, failed: "crashed" }],
  ].map(([message, reading]) =>
    benchOutcome(message as (typeof messages)[number], {
      tool: "omoi",
      version: "1",
      withSender: true,
      reading: reading as Reading,
    }),
  );
  expect(wrongOnOffered(messages.map(indexed), outcomes).map(({ id }) => id)).toEqual(["b", "c"]);
});

/** Whether our smaller copy of a model is close enough to its original, on made-up readings. */
import { describe, expect, test } from "vitest";
import { agreement, compared, LIMITS, type Tagged, verdict } from "../src/bench/shrunk.ts";
import { NOTHING, other, PAID, payment } from "./fixtures/bench.ts";

/** A text in parts, each with its field. "-" means none. */
const tagged = (parts: [string, string][]): Tagged => {
  let at = 0;
  const offsets = parts.map(([part]): [number, number] => {
    const start = at;
    at += [...part].length;
    return [start, at];
  });
  return { offsets, labels: parts.map(([, label]) => label) };
};

describe("how many pieces of the original have the same field in the copy", () => {
  const original = tagged([
    ["Rs", "B-amount_debit"],
    [" 500", "I-amount_debit"],
    [" to", "O"],
    [" ASHA", "B-counterparty"],
  ]);
  test("other cuts and another start of the same field don't count as a difference", () => {
    const copy = tagged([
      ["Rs", "B-amount_debit"],
      [" 5", "I-amount_debit"],
      ["00", "B-amount_debit"],
      [" to", "O"],
      [" AS", "B-counterparty"],
      ["HA", "I-counterparty"],
    ]);
    expect(agreement(original, copy)).toEqual({ same: 4, all: 4 });
  });
  test("a piece counts only if all its characters have the same field", () => {
    const copy = tagged([
      ["Rs", "B-amount_debit"],
      [" 5", "I-amount_debit"],
      ["00", "O"],
      [" to", "O"],
      [" ASHA", "B-account"],
    ]);
    expect(agreement(original, copy)).toEqual({ same: 2, all: 4 });
  });
  test("what the copy didn't reach has no field, and the marks at both ends don't count", () => {
    const marks = (inner: Tagged): Tagged => ({
      offsets: [[0, 0], ...inner.offsets, [0, 0]],
      labels: ["O", ...inner.labels, "B-bank"],
    });
    const copy = tagged([["Rs", "B-amount_debit"]]);
    // " to" has no field in either.
    expect(agreement(marks(original), marks(copy))).toEqual({ same: 2, all: 4 });
  });
  test("a space that was added in front stands for the character after it", () => {
    const spaced: Tagged = {
      offsets: [
        [0, 1],
        [0, 2],
      ],
      labels: ["O", "B-amount_debit"],
    };
    expect(agreement(spaced, tagged([["Rs", "I-amount_debit"]]))).toEqual({ same: 2, all: 2 });
  });
});

test("both are scored by the label guide, and what only one of them reads right is counted", () => {
  const wrong = { ...PAID, amountPaise: 1 };
  const rows = [
    { message: payment("p1"), original: PAID, copy: PAID },
    { message: payment("p2"), original: PAID, copy: wrong },
    { message: payment("p3"), original: wrong, copy: PAID },
    { message: other("m1"), original: NOTHING, copy: NOTHING },
    // Both are wrong, and not in the same way.
    { message: other("m2"), original: PAID, copy: { ...PAID, counterparty: "Somebody" } },
  ];
  expect(compared(rows)).toEqual({
    messages: 5,
    originalRight: 3,
    copyRight: 3,
    onlyOriginalRight: 1,
    onlyCopyRight: 1,
    sameAnswer: 2,
  });
});

describe("the limits", () => {
  const counts = (originalRight: number, copyRight: number, messages = 1000) => ({
    messages,
    originalRight,
    copyRight,
    onlyOriginalRight: 0,
    onlyCopyRight: 0,
    sameAnswer: 0,
  });
  const size = { modelBytes: 60_000_000, pageBytes: 65_000_000 };
  test("they are the ones that were written down before any model ran", () => {
    expect(LIMITS).toEqual({ modelBytes: 60_000_000, pageBytes: 65_000_000, pointsLost: 1 });
  });
  test("one point may be lost and no more, in whole messages", () => {
    expect(verdict(counts(800, 790), size)).toEqual({ accepted: true, problems: [] });
    expect(verdict(counts(800, 900), size).accepted).toBe(true);
    expect(verdict(counts(800, 789), size)).toEqual({
      accepted: false,
      problems: ["it loses more than 1 point"],
    });
    // 21 of 2,117 is 0.99 points, 22 is 1.04.
    expect(verdict(counts(1000, 979, 2117), size).accepted).toBe(true);
    expect(verdict(counts(1000, 978, 2117), size).accepted).toBe(false);
  });
  test("a file that is too large is refused, however well it reads", () => {
    expect(verdict(counts(800, 800), { ...size, modelBytes: 60_000_001 }).problems).toEqual([
      "the model is over 60 MB",
    ]);
    expect(verdict(counts(800, 800), { ...size, pageBytes: 65_000_001 }).problems).toEqual([
      "a page would load over 65 MB",
    ]);
  });
  test("without a message there is nothing to accept", () => {
    expect(() => verdict(counts(0, 0, 0), size)).toThrow("no messages");
  });
});

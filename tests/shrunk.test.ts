/** Whether our smaller copy of a model is close enough to its original, on made-up readings. */
import { describe, expect, test } from "vitest";
import { type BenchOutcome, benchOutcome } from "../src/bench/outcomes.ts";
import {
  agreement,
  compared,
  LIMITS,
  type Pieces,
  shrunkResult,
  type Tagged,
  verdict,
} from "../src/bench/shrunk.ts";
import type { Message, Reading } from "../src/core/types.ts";
import { indexed, NOTHING, other, PAID, payment } from "./fixtures/bench.ts";

/** A text in parts, each with its label. */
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

const WRONG: Reading = { ...PAID, amountPaise: 1 };
/** What a run saves for a tool that takes no sender: the same reading in both ways. */
const saved = (tool: string, readings: [Message, Reading][]): BenchOutcome[] =>
  readings.flatMap(([message, reading]) =>
    [true, false].map((withSender) =>
      benchOutcome(message, { tool, version: "1", withSender, reading }),
    ),
  );
const [p1, p2, p3] = [payment("p1"), payment("p2"), payment("p3")];
const [m1, m2] = [other("m1"), other("m2")];
const messages = [p1, p2, p3, m1, m2];
const original = saved("altslate", [
  [p1, PAID],
  [p2, PAID],
  [p3, WRONG],
  [m1, NOTHING],
  [m2, PAID],
]);
const copy = saved("altslate-shrunk", [
  [p1, PAID],
  [p2, WRONG],
  [p3, PAID],
  [m1, NOTHING],
  [m2, PAID],
]);
const index = messages.map(indexed);

describe("both are compared by what the benchmark saved about them", () => {
  test("a message counts as right by the label guide, and those that only one reads are counted", () => {
    expect(compared(index, original, copy)).toEqual({
      messages: 5,
      originalRight: 3,
      copyRight: 3,
      onlyOriginalRight: 1,
      onlyCopyRight: 1,
    });
  });
  test("the one more try of a late reading counts", () => {
    const late = original.map((outcome) =>
      outcome.id === "p1"
        ? { ...outcome, right: false, failed: true, failure: "late" as const }
        : outcome,
    );
    const again = original
      .filter(({ id }) => id === "p1")
      .map((outcome) => ({ ...outcome, again: true as const }));
    expect(compared(index, [...late, ...again], copy).originalRight).toBe(3);
  });
  test("a message that one of them hasn't read stops the comparison", () => {
    const missing = copy.filter(({ id }) => id !== "p2");
    expect(() => compared(index, original, missing)).toThrow("p2");
  });
  test("so does a late reading that hasn't had its one more try", () => {
    const late = copy.map((outcome) =>
      outcome.id === "m1"
        ? { ...outcome, right: false, failed: true, failure: "late" as const }
        : outcome,
    );
    expect(() => compared(index, original, late)).toThrow("m1");
  });
});

describe("the limits", () => {
  const counts = (originalRight: number, copyRight: number, of = 1000) => ({
    messages: of,
    originalRight,
    copyRight,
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

test("all sets count together, and messages with Tamil letters are given apart", () => {
  const set = (ids: string[]) => ({
    index: index.filter(({ id }) => ids.includes(id)),
    original: original.filter(({ id }) => ids.includes(id)),
    copy: copy.filter(({ id }) => ids.includes(id)),
  });
  const pieces = (same: number, all: number, sameAnswer: number, tamil: string[]): Pieces => ({
    same,
    all,
    sameAnswer,
    tamil,
    originalAtLimit: 0,
    copyAtLimit: 1,
  });
  const result = shrunkResult(
    { dev: set(["p1", "p2", "m1"]), "scam-text": set(["p3", "m2"]) },
    { dev: pieces(90, 100, 2, []), "scam-text": pieces(40, 50, 1, ["p3"]) },
    { modelBytes: 5, tokenizerGzipBytes: 6, runtimeGzipBytes: 7 },
  );
  expect(result.labels).toBe("generated together with the messages, not yet checked by a person");
  expect(result.size.pageBytes).toBe(18);
  expect(result.all).toEqual({
    messages: 5,
    originalRight: 3,
    copyRight: 3,
    onlyOriginalRight: 1,
    onlyCopyRight: 1,
    sameAnswer: 3,
    pieces: { same: 130, all: 150 },
    originalAtLimit: 0,
    copyAtLimit: 2,
  });
  expect(result.accepted).toBe(true);
  expect(result.sets.dev).toMatchObject({ messages: 3, originalRight: 3, copyRight: 2 });
  expect(result.apart).toEqual({
    withTamilLetters: {
      messages: 1,
      originalRight: 0,
      copyRight: 1,
      onlyOriginalRight: 0,
      onlyCopyRight: 1,
    },
    others: {
      messages: 4,
      originalRight: 3,
      copyRight: 2,
      onlyOriginalRight: 1,
      onlyCopyRight: 0,
    },
  });
  // The same ID in two sets stands for two messages.
  const twice = shrunkResult(
    { dev: set(["p1"]), "scam-text": set(["p1", "p3"]) },
    { dev: pieces(1, 1, 1, []), "scam-text": pieces(1, 1, 1, ["p1"]) },
    { modelBytes: 5, tokenizerGzipBytes: 6, runtimeGzipBytes: 7 },
  );
  expect(twice.all.messages).toBe(3);
  expect(twice.apart.withTamilLetters.messages).toBe(1);
  // Half of a run decides nothing.
  expect(() =>
    shrunkResult(
      { dev: set(["p1"]), "scam-text": set(["p3"]) },
      { dev: pieces(1, 1, 1, []) },
      { modelBytes: 5, tokenizerGzipBytes: 6, runtimeGzipBytes: 7 },
    ),
  ).toThrow("scam-text");
});

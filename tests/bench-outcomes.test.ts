/** Which sender is tried again, what is written down about a reading, and which of two readings counts. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import {
  type BenchOutcome,
  benchFile,
  benchOutcome,
  countedOutcome,
  failureOf,
  readBench,
} from "../src/bench/outcomes.ts";
import { otherSender, senderShape } from "../src/bench/senders.ts";
import type { Message, Reading } from "../src/core/types.ts";
import { FIELDS } from "../src/core/types.ts";

const paid: Message = {
  id: "tea-1",
  split: "dev",
  family: "tea",
  root: "tea",
  bank: "Axis Bank",
  reservedBank: false,
  lang: "en",
  kind: "upi",
  sender: "VM-AXISBK-T",
  text: "Rs 12.50 debited from a/c XX3456 to Zebra Lanterns",
  receivedOn: "",
  gold: {
    direction: "debit",
    amountPaise: 1250,
    accountTail: ["3456"],
    counterparty: ["Zebra Lanterns"],
    spans: {},
  },
  origin: "test",
};
const code: Message = {
  ...paid,
  id: "code-1",
  kind: "otp",
  text: "Your code for Rs 12.50 is 9",
  gold: { direction: "none", amountPaise: null, accountTail: [], counterparty: [], spans: {} },
};
const right: Reading = {
  direction: "debit",
  amountPaise: 1250,
  accountTail: "3456",
  counterparty: "Zebra Lanterns",
  offered: [...FIELDS],
};
const nothing: Reading = {
  direction: "none",
  amountPaise: null,
  accountTail: null,
  counterparty: null,
  offered: [...FIELDS],
};
const run = { tool: "a", version: "1", withSender: true };
const outcome = (reading: Reading, over: object = {}, message = paid) =>
  benchOutcome(message, { ...run, reading, ...over });

describe("which sender is tried again", () => {
  test.each<[string, string, ReturnType<typeof otherSender>]>([
    ["-T", "VM-AXISBK-T", { rule: "ending", sender: "VM-AXISBK-S" }],
    ["-T without a prefix", "AXISBK-T", { rule: "ending", sender: "AXISBK-S" }],
    ["a small t", "vm-axisbk-t", { rule: "ending", sender: "vm-axisbk-S" }],
    ["a name alone", "BANDHN", { rule: "bank-name", sender: "VM-BANDHN-S" }],
    ["-S", "VM-AXISBK-S", null],
    ["-P", "VM-AXISBK-P", null],
    ["-G", "VM-AXISBK-G", null],
    ["a prefix and no ending", "VM-AXISBK", null],
    ["a phone", "+915551234567", null],
    ["a short number", "56767", null],
    ["none", "", null],
    // The T belongs to the name.
    ["a name that ends in T", "VM-SBICRT", null],
  ])("%s", (_, sender, expected) => {
    expect(otherSender(sender)).toEqual(expected);
  });
  test("each sender has a shape that can be counted", () => {
    const senders = [
      "",
      "VM-A-T",
      "VM-A-S",
      "VM-A-P",
      "BANDHN",
      "VM-AXISBK",
      "+915551234567",
      "a b",
    ];
    expect(senders.map(senderShape)).toEqual([
      "none",
      "-T",
      "-S",
      "-P",
      "bank-name",
      "no-ending",
      "phone",
      "other",
    ]);
  });
});

describe("what is written down", () => {
  test("a right and a wrong reading", () => {
    expect(outcome(right)).toMatchObject({ right: true, failed: false, checked: true });
    expect(outcome(right)).not.toHaveProperty("lenient");
    const short = outcome({ ...right, counterparty: "Zebra" });
    expect(short).toMatchObject({ right: false, lenient: true });
    expect(short.fields.counterparty).toBe("wrong");
    expect(outcome({ ...right, counterparty: "Ola" })).not.toHaveProperty("lenient");
  });
  test("the checks that doubted it, and none if there was nothing to look at", () => {
    expect(outcome({ ...right, amountPaise: 99 }).doubts).toEqual(["in-text", "whole-amount"]);
    expect(outcome(right)).not.toHaveProperty("doubts");
    expect(outcome(nothing)).not.toHaveProperty("checked");
  });
  test.each([
    ["gave no answer in 2 seconds", "late"],
    // The container itself was silent for a minute. The 2 seconds had nothing to do with it.
    ["gave no answer in 60 seconds", "silent"],
    ["crashed", "crashed"],
    ["threw TypeError", "threw"],
    ["gave no reading", "other"],
  ])("%s is %s", (reason, kind) => {
    expect(failureOf(reason)).toBe(kind);
    expect(outcome({ ...nothing, failed: reason })).toMatchObject({ failed: true, failure: kind });
  });
  test("both guards word the 2 seconds in the same way", () => {
    const kotlin = readFileSync(
      new URL("../adapters/jvm/src/main/kotlin/Runner.kt", import.meta.url),
      "utf8",
    );
    expect(kotlin).toContain("LIMIT_MS = 2_000L");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: this is Kotlin
    expect(kotlin).toContain('"gave no answer in ${LIMIT_MS / 1000} seconds"');
  });
  test("a note becomes a listed mark or is dropped", () => {
    const marks = { "read with its general rules": "general-rules" };
    const note = "read with its general rules";
    expect(outcome({ ...right, note }, { marks }).marks).toEqual(["general-rules"]);
    expect(outcome({ ...right, note: "Zebra Lanterns" }, { marks })).not.toHaveProperty("marks");
  });
  test("no text, also if it hides in the reason of a failure", () => {
    const reading = { ...nothing, failed: "threw Zebra Lanterns 12.50", note: "Zebra" };
    const file = benchFile([outcome(reading)]);
    for (const part of ["Zebra", "Lanterns", "12.50", "3456"]) expect(file).not.toContain(part);
  });
  test("the file gives back what went in, and refuses anything else", () => {
    const all = [outcome(right), outcome(nothing, { rule: "ending", again: true })];
    expect(readBench(benchFile(all))).toEqual(all);
    const bad: object[] = [
      { version: "Zebra Lanterns: sold" },
      { rule: "guess" },
      { failure: "Zebra" },
      { doubts: ["Zebra"] },
      { marks: ["Zebra Lanterns"] },
      { again: "yes" },
      { extra: "Zebra" },
      // Marked failed but with no kind of failure.
      { failed: true },
    ];
    for (const change of bad) {
      expect(() => benchFile([{ ...outcome(right), ...change }])).toThrow("may hold");
      expect(() => readBench(`${JSON.stringify({ ...outcome(right), ...change })}\n`)).toThrow(
        "may hold",
      );
    }
  });
});

describe("the better reading counts", () => {
  const pick = (given: BenchOutcome, other: BenchOutcome, payment = true) =>
    countedOutcome([given, other], payment);
  const swapped = (reading: Reading, message = paid) =>
    outcome(reading, { rule: "ending" }, message);

  test("the repeat, if only it is right", () => {
    const picked = pick(outcome(nothing), swapped(right));
    expect(picked).toMatchObject({ helped: "ending", madeRight: true });
    expect(picked?.outcome.right).toBe(true);
  });
  test("the one as sent, if only it is right", () => {
    const picked = pick(outcome(right), swapped(nothing));
    expect(picked).toMatchObject({ helped: null, madeRight: false });
    expect(picked?.outcome.right).toBe(true);
  });
  test("the one as sent, if both are the same", () => {
    expect(pick(outcome(right), swapped(right))?.helped).toBeNull();
    expect(pick(outcome(nothing), swapped(nothing))?.helped).toBeNull();
  });
  test("a message without a payment: a refusal as sent stays right", () => {
    const picked = pick(outcome(nothing, {}, code), swapped(right, code), false);
    expect(picked?.outcome.right).toBe(true);
    expect(picked?.helped).toBeNull();
  });
  test("neither is right: the one that got more, and it isn't counted as made right", () => {
    const picked = pick(outcome(nothing), swapped({ ...right, counterparty: "Zebra" }));
    expect(picked).toMatchObject({ helped: "ending", madeRight: false });
    expect(picked?.outcome.fields.amountPaise).toBe("right");
  });
  test("fields of two readings are never mixed", () => {
    const one = outcome({ ...right, accountTail: "9999" });
    const two = swapped({ ...right, counterparty: "Ola" });
    const picked = pick(one, two);
    expect(picked?.outcome.right).toBe(false);
    expect([one, two]).toContain(picked?.outcome);
  });
  test("a second try after the time limit takes the place of the first", () => {
    const late = outcome({ ...nothing, failed: "gave no answer in 2 seconds" });
    expect(countedOutcome([late], true)).toMatchObject({ waiting: true });
    const again = outcome(right, { again: true });
    const picked = countedOutcome([late, again], true);
    expect(picked).toMatchObject({ waiting: false });
    expect(picked?.outcome.right).toBe(true);
    // Even if the second one is worse or late again.
    const lateAgain = { ...late, again: true as const };
    expect(countedOutcome([late, lateAgain], true)).toMatchObject({ waiting: false });
  });
  test("nothing at all, or a repeat alone, gives nothing", () => {
    expect(countedOutcome([], true)).toBeNull();
    expect(countedOutcome([swapped(right)], true)).toBeNull();
  });
});

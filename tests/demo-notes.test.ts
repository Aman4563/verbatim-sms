/** What our checks find odd about an answer stands beside the value that it is about, in a few words. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { runChecks } from "../src/core/checks.ts";
import { readBothWays } from "../src/core/tool.ts";
import { FIELDS, type Message, type Reading } from "../src/core/types.ts";
import { tools } from "../src/tools/registry.ts";
import { showsTwoPayments } from "../web/frame/message.ts";
import { notesOn, withoutGaps } from "../web/frame/notes.ts";
import { hideCode } from "../web/frame/password.ts";

const messages = readFileSync(new URL("../data/dev.jsonl", import.meta.url), "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);
/** What each tool in the page makes of each message, with its sender and without. */
const answers: { text: string; reading: Reading }[] = [];
for (const message of messages)
  for (const tool of tools)
    for (const reading of Object.values(await readBothWays(tool, message)))
      answers.push({ text: message.text, reading });

const answer = (values: Partial<Reading>): Reading => ({
  direction: "none",
  amountPaise: null,
  accountTail: null,
  counterparty: null,
  offered: [...FIELDS],
  ...values,
});
const PAID = "Rs.90.00 debited from A/c XX4521 to ASHA STORES. Ref 700123. Avl Bal Rs.812.00";

it.each([
  ["what is right", PAID, { direction: "debit", amountPaise: 9000, accountTail: "4521" }, {}],
  [
    "each value that isn't there, not only the first",
    PAID,
    { amountPaise: 777, accountTail: "9999", counterparty: "RAVI" },
    {
      amountPaise: "not in the message",
      accountTail: "not in the message",
      counterparty: "not in the message",
    },
  ],
  ["a part of a number", PAID, { amountPaise: 70_000 }, { amountPaise: "not an amount there" }],
  ["a balance", PAID, { amountPaise: 81_200 }, { amountPaise: "looks like a balance or a limit" }],
  ["no digits", PAID, { accountTail: "XX" }, { accountTail: "no digits" }],
  ["no amount at all", PAID, { amountPaise: Number.NaN }, { amountPaise: "not an amount" }],
  [
    "a payment that failed",
    "Your payment of Rs.90.00 to ASHA STORES was declined.",
    { direction: "debit", counterparty: "ASHA STORES" },
    { direction: "the message says it failed" },
  ],
  [
    "a payment that nobody made yet",
    "Approve Rs.90.00 to ASHA STORES?",
    { direction: "debit" },
    { direction: "no word says it was paid" },
  ],
] as const)("notes %s", (_, text, values, wanted) => {
  expect(notesOn(text, answer(values))).toEqual(wanted);
});

it("says something whenever a check of the benchmark finds something, and never otherwise", () => {
  expect(answers).toHaveLength(messages.length * tools.length * 2);
  let odd = 0;
  for (const { text, reading } of answers) {
    const found = runChecks(text, reading).some(({ result }) => result === "failed");
    const notes = Object.values(notesOn(text, reading));
    expect([text, reading, notes.length > 0]).toEqual([text, reading, found]);
    for (const note of notes) expect(note).toMatch(/^\p{Ll}[\p{L}' ]+$/u);
    if (found) odd += 1;
  }
  expect(odd).toBeGreaterThan(100);
});

it("has nothing to say about a tool that gave no answer", () => {
  expect(notesOn(PAID, answer({ direction: "debit", failed: "crashed" }))).toEqual({});
});

it("finds the same in a text whose long gaps are shortened", () => {
  for (const { text, reading } of answers) {
    const wide = text.replace(/ /g, "  ").replace(/\n/g, " \n\n ");
    expect(withoutGaps(wide)).toBe(withoutGaps(text));
    expect(runChecks(withoutGaps(text), reading)).toEqual(runChecks(text, reading));
  }
});

it("never makes a visitor wait, whatever they paste", () => {
  const reading = answer({ direction: "debit", amountPaise: 100, counterparty: "ASHA" });
  const starts = ["Rs 1", "1", "Rs 1 bal", "code: ", "a/c ", "if "];
  const pieces = [
    " ",
    "\n",
    " \n",
    "\t",
    ".",
    "-",
    "=",
    "*",
    "1",
    "1,",
    "1 ",
    "a1",
    "is ",
    "Rs 1 ",
  ];
  for (const start of starts)
    for (const piece of pieces) {
      const text = `${start}${piece.repeat(2000 / piece.length)}`.slice(0, 1990);
      for (const [name, run] of Object.entries({ hideCode, showsTwoPayments }))
        expect([name, start, piece, timeOf(() => run(`${text}!`)) < 500]).toEqual([
          name,
          start,
          piece,
          true,
        ]);
      const took = timeOf(() => notesOn(`${text}!`, reading));
      expect(["notes", start, piece, took < 500]).toEqual(["notes", start, piece, true]);
    }
});

function timeOf(run: () => unknown): number {
  const began = performance.now();
  run();
  return performance.now() - began;
}

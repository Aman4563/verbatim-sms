/** The checks of the benchmark don't know the right answer. What they find odd about a value stands beside it. */
import { type Check, runChecks } from "../../src/core/checks.ts";
import { FIELDS, type Field, type Reading } from "../../src/core/types.ts";

/** What checks.ts says, in a few words that fit below a value. */
const NOTES: Record<string, string> = {
  "the amount isn't in the message": "not in the message",
  "the account isn't in the message": "not in the message",
  "the name isn't in the message": "not in the message",
  "no whole number in the message is this amount": "not an amount there",
  "the amount stands beside a balance, a limit or a sum due": "looks like a balance or a limit",
  "the amount isn't a number of paise": "not an amount",
  "the account has no digits": "no digits",
  "the message says that it did not go through": "the message says it failed",
  "no word says that it was completed": "no word says it was paid",
};

const CHECKS_OF: Record<Field, readonly Check[]> = {
  direction: ["completed"],
  amountPaise: ["in-text", "whole-amount", "not-a-balance"],
  accountTail: ["in-text"],
  counterparty: ["in-text"],
};

/** The checks need seconds for a very long gap, and it tells them no more than a short one. */
export const withoutGaps = (text: string): string =>
  text.replace(/\s+/g, (gap) => (gap.includes("\n") ? "\n" : " "));

export function notesOn(text: string, reading: Reading): Partial<Record<Field, string>> {
  if (reading.failed !== undefined) return {};
  const { offered, counterparty } = reading;
  const nothing: Reading = {
    direction: "none",
    amountPaise: null,
    accountTail: null,
    counterparty: null,
    offered,
  };
  const plain = withoutGaps(text);
  const notes: Partial<Record<Field, string>> = {};
  for (const field of FIELDS) {
    // Each value by itself, because the first check names only the first value that isn't there.
    const alone = { ...nothing, [field]: reading[field] };
    // Words inside of a name say nothing about a payment, so that check has to know the name.
    if (field === "direction") alone.counterparty = counterparty;
    const reason = runChecks(plain, alone).find(
      (one) => one.reason !== undefined && CHECKS_OF[field].includes(one.check),
    )?.reason;
    if (reason !== undefined) notes[field] = NOTES[reason] ?? reason;
  }
  return notes;
}

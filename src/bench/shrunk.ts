/**
 * Whether our smaller copy of altslate small reads as well as its original. The limits, and how each figure is counted,
 * were written down here and in docs/method.md before any model ran.
 */
import type { Message, Reading } from "../core/types.ts";
import type { OutsideMessage } from "../external/map.ts";
import { benchOutcome } from "./outcomes.ts";

/** Sizes in bytes, with 1 MB as 1,000,000. A page loads the model, the tokenizer and the runtime. */
export const LIMITS = { modelBytes: 60_000_000, pageBytes: 65_000_000, pointsLost: 1 };

/** The pieces of one text, each with the label that a model gave it. */
export interface Tagged {
  offsets: readonly (readonly [start: number, end: number])[];
  labels: readonly string[];
}

/** The field of each character. The last piece that stands for it decides, because an added space comes before it. */
function fieldsOf({ offsets, labels }: Tagged): Map<number, string> {
  const fields = new Map<number, string>();
  for (const [i, [start, end]] of offsets.entries()) {
    const field = (labels[i] ?? "O").replace(/^[BI]-/, "");
    for (let at = start; at < end; at += 1) fields.set(at, field);
  }
  return fields;
}

/**
 * How many pieces of the original have the same field in the copy. The two cut a text in different places, so the
 * characters of each piece are compared. A character that a model didn't reach has no field.
 */
export function agreement(original: Tagged, copy: Tagged): { same: number; all: number } {
  const [before, after] = [fieldsOf(original), fieldsOf(copy)];
  const pieces = original.offsets.filter(([start, end]) => end > start);
  const same = pieces.filter(([start, end]) => {
    for (let at = start; at < end; at += 1) {
      if ((before.get(at) ?? "O") !== (after.get(at) ?? "O")) return false;
    }
    return true;
  });
  return { same: same.length, all: pieces.length };
}

export interface Compared {
  messages: number;
  originalRight: number;
  copyRight: number;
  onlyOriginalRight: number;
  onlyCopyRight: number;
  /** The same direction, amount, account and name, right or wrong. */
  sameAnswer: number;
}

export interface Row {
  message: Message | OutsideMessage;
  original: Reading;
  copy: Reading;
}

const answerOf = ({ direction, amountPaise, accountTail, counterparty }: Reading) =>
  JSON.stringify([direction, amountPaise, accountTail, counterparty]);

/** A message is right by the label guide, as in the report: all four fields, or the direction if nothing was paid. */
export function compared(rows: readonly Row[]): Compared {
  const isRight = (message: Row["message"], reading: Reading) =>
    benchOutcome(message, { tool: "model", version: "1", withSender: false, reading }).right;
  const both = rows.map(({ message, original, copy }) => ({
    original: isRight(message, original),
    copy: isRight(message, copy),
    same: answerOf(original) === answerOf(copy),
  }));
  const count = (test: (row: (typeof both)[number]) => boolean) => both.filter(test).length;
  return {
    messages: both.length,
    originalRight: count((row) => row.original),
    copyRight: count((row) => row.copy),
    onlyOriginalRight: count((row) => row.original && !row.copy),
    onlyCopyRight: count((row) => row.copy && !row.original),
    sameAnswer: count((row) => row.same),
  };
}

/** `counts` is for all messages together. In whole numbers, so that nothing is rounded to a limit. */
export function verdict(
  { messages, originalRight, copyRight }: Compared,
  { modelBytes, pageBytes }: { modelBytes: number; pageBytes: number },
): { accepted: boolean; problems: string[] } {
  if (messages === 0) throw new Error("no messages were compared");
  const problems = [
    ...(modelBytes > LIMITS.modelBytes ? ["the model is over 60 MB"] : []),
    ...(pageBytes > LIMITS.pageBytes ? ["a page would load over 65 MB"] : []),
    ...((originalRight - copyRight) * 100 > LIMITS.pointsLost * messages
      ? ["it loses more than 1 point"]
      : []),
  ];
  return { accepted: problems.length === 0, problems };
}

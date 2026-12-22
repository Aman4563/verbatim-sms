import { accountDigits, nameKey, nameWords } from "./normalise.ts";
import { type Direction, FIELDS, type Field, type Gold, type Reading } from "./types.ts";

export type FieldResult = "right" | "wrong" | "missing" | "invented" | "not-offered";

export interface Score {
  /** The whole message was read right. If the true direction is none, only direction counts. */
  coreExact: boolean;
  fields: Record<Field, FieldResult>;
}

/** `same` is only asked when both sides have a value. */
function compare(expected: boolean, given: boolean, same: () => boolean): FieldResult {
  if (!expected) return given ? "invented" : "right";
  if (!given) return "missing";
  return same() ? "right" : "wrong";
}

/** The last 4 digits must match, or the last 3 if either side has only 3. */
function sameAccount(gold: string, given: string): boolean {
  const digits = accountDigits(given);
  const length = Math.min(4, gold.length, digits.length);
  return length >= 3 && gold.slice(-length) === digits.slice(-length);
}

const isPaise = (amount: number | null) =>
  amount === null || (Number.isSafeInteger(amount) && amount >= 0);

/** A slip in our own labels or adapters must stop the run, not count against a tool. */
function assertValid(gold: Gold, reading: Reading): void {
  if (!isPaise(reading.amountPaise)) throw new Error("a reading's amount must be whole paise");
  for (const field of FIELDS) {
    if (field !== "direction" && reading[field] !== null && !reading.offered.includes(field)) {
      throw new Error(`a reading gives ${field} but doesn't offer it`);
    }
  }
  if (gold.direction === "none") return;
  if (!isPaise(gold.amountPaise)) throw new Error("a label's amount must be whole paise");
  if (gold.accountTail !== null && !/^\d{3,4}$/.test(gold.accountTail)) {
    throw new Error("a label's account must be 3 or 4 digits");
  }
  if (gold.counterparty.some((form) => nameKey(form) === "")) {
    throw new Error("a label's counterparty must not be blank");
  }
}

export function scoreMessage(gold: Gold, reading: Reading): Score {
  assertValid(gold, reading);
  const isPayment = (direction: Direction) => direction !== "none";
  const payment = isPayment(gold.direction);
  // Values that come with "none" record nothing, so they do no harm on a message that is none.
  const ignored = !payment && !isPayment(reading.direction);

  const { amountPaise, accountTail, counterparty } = reading;
  const fields: Record<Field, FieldResult> = {
    direction: compare(
      payment,
      isPayment(reading.direction),
      () => gold.direction === reading.direction,
    ),
    amountPaise: compare(
      payment && gold.amountPaise !== null,
      !ignored && amountPaise !== null,
      () => gold.amountPaise === amountPaise,
    ),
    accountTail: compare(
      payment && gold.accountTail !== null,
      !ignored && (accountTail ?? "").trim() !== "",
      () => sameAccount(gold.accountTail ?? "", accountTail ?? ""),
    ),
    counterparty: compare(
      payment && gold.counterparty.length > 0,
      !ignored && nameKey(counterparty ?? "") !== "",
      () => gold.counterparty.some((form) => nameKey(form) === nameKey(counterparty ?? "")),
    ),
  };
  for (const field of FIELDS) {
    if (!reading.offered.includes(field)) fields[field] = "not-offered";
  }
  const counted: readonly Field[] = payment ? FIELDS : ["direction"];
  return { coreExact: counted.every((field) => fields[field] === "right"), fields };
}

/**
 * How many words a reading shares with the closest accepted form, from 0 to 1: twice the shared
 * words over the words on both sides. It is reported beside the score and never changes it.
 */
export function counterpartyOverlap(accepted: string[], given: string | null): number {
  const words = nameWords(given ?? "");
  return Math.max(
    0,
    ...accepted.map((form) => {
      const left = nameWords(form);
      const total = left.length + words.length;
      let shared = 0;
      for (const word of words) {
        const at = left.indexOf(word);
        if (at === -1) continue;
        left.splice(at, 1);
        shared += 1;
      }
      return total === 0 ? 0 : (2 * shared) / total;
    }),
  );
}

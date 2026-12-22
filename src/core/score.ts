import { accountDigits, nameKey, nameParts, nameWords } from "./normalise.ts";
import { FIELDS, type Field, type Gold, type Message, type Reading } from "./types.ts";

export type FieldResult = "right" | "wrong" | "missing" | "invented" | "not-offered";

export interface Score {
  /** The whole message was read right. If the true direction is none, only direction counts. */
  coreExact: boolean;
  /**
   * The fields that kept it from being core exact. If all of them are "not-offered", the tool was
   * right on everything it offers.
   */
  blockedBy: Field[];
  fields: Record<Field, FieldResult>;
  /** What was unusable about the tool's values. The values themselves are left out. */
  notes: string[];
}

/** The `kind` of a message that copies a real alert exactly. No answer to it would be fair. */
export const EXACT_COPY = "exact-copy";

/** Set apart the messages that can't be scored, so that a report can say how many there were. */
export function separateUnscored(messages: Message[]): {
  scored: Message[];
  unscored: Message[];
} {
  return {
    scored: messages.filter(({ kind }) => kind !== EXACT_COPY),
    unscored: messages.filter(({ kind }) => kind === EXACT_COPY),
  };
}

/** Whether a tool returned 3 digits where the message shows 4 or more. */
function isShorter(gold: string | null, given: unknown): boolean {
  return gold?.length === 4 && typeof given === "string" && accountDigits(given).length === 3;
}

/**
 * All the digits that the message shows must match, and more would be invented. A label of 4 digits
 * may stand for a longer number, so then the last 4 are compared, or the last 3 if the tool returned
 * only 3.
 */
function sameAccount(gold: string, given: string): boolean {
  const digits = accountDigits(given);
  if (isShorter(gold, given)) return gold.slice(-3) === digits;
  return gold === (gold.length === 4 ? digits.slice(-4) : digits);
}

/** Whether a tool returned more digits than the message has. A label of 4 may stand for more. */
function showsMore(gold: string | null, given: unknown): boolean {
  if (gold === null || gold.length === 4 || typeof given !== "string") return false;
  return accountDigits(given).length > gold.length;
}

const isDirection = (value: unknown) => value === "debit" || value === "credit" || value === "none";
const isPaise = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
const isText = (value: unknown) => typeof value === "string";

/** What a tool's value must be, if it gives one. */
const USABLE: Record<Field, { test: (value: unknown) => boolean; rule: string }> = {
  direction: { test: isDirection, rule: "must be debit, credit or none" },
  amountPaise: { test: isPaise, rule: "must be whole paise, 0 or more" },
  accountTail: { test: isText, rule: "must be text" },
  counterparty: { test: isText, rule: "must be text" },
};

/** Whether a tool gave anything for a field. Blank text is nothing, and so is the direction "none". */
function isGiven(field: Field, value: unknown): boolean {
  if (field === "direction" && value === "none") return false;
  if (typeof value !== "string") return value !== null && value !== undefined;
  return (field === "counterparty" ? nameKey(value) : value.trim()) !== "";
}

/** A slip in our own labels must stop the run, not count for or against a tool. */
function assertLabel(gold: Gold): void {
  if (!isDirection(gold.direction)) throw new Error("a label has an unknown direction");
  if (gold.direction === "none") return;
  if (gold.amountPaise !== null && !isPaise(gold.amountPaise)) {
    throw new Error("a label's amount must be whole paise");
  }
  if (gold.accountTail !== null && !/^\d{2,4}$/.test(gold.accountTail)) {
    throw new Error("a label's account must be 2 to 4 digits");
  }
  if (gold.counterparty.some((form) => nameKey(form) === "")) {
    throw new Error("a label's counterparty must not be blank");
  }
}

export function scoreMessage(gold: Gold, reading: Reading): Score {
  assertLabel(gold);
  const payment = gold.direction !== "none";
  // Whether the message has a value for the field, and whether a usable value matches it.
  const expected: Record<Field, boolean> = {
    direction: payment,
    amountPaise: payment && gold.amountPaise !== null,
    accountTail: payment && gold.accountTail !== null,
    counterparty: payment && gold.counterparty.length > 0,
  };
  const matches: Record<Field, () => boolean> = {
    direction: () => gold.direction === reading.direction,
    amountPaise: () => gold.amountPaise === reading.amountPaise,
    accountTail: () => sameAccount(gold.accountTail ?? "", reading.accountTail ?? ""),
    counterparty: () =>
      gold.counterparty.some((form) => nameKey(form) === nameKey(reading.counterparty ?? "")),
  };
  // Values that come with "none" record nothing, so they do no harm on a message that is none.
  const ignored = !payment && reading.direction === "none";

  const notes: string[] = [];
  const result = (field: Field): FieldResult => {
    const value = reading[field];
    const given = isGiven(field, value);
    const usable = !given || USABLE[field].test(value);
    if (!usable) notes.push(`${field} ${USABLE[field].rule}`);
    if (!reading.offered.includes(field)) {
      if (given && field !== "direction") notes.push(`${field} has a value but isn't offered`);
      return "not-offered";
    }
    if (ignored) return "right";
    if (!usable) return "wrong";
    if (!expected[field]) return given ? "invented" : "right";
    if (!given) return "missing";
    return matches[field]() ? "right" : "wrong";
  };
  const fields: Record<Field, FieldResult> = {
    direction: result("direction"),
    amountPaise: result("amountPaise"),
    accountTail: result("accountTail"),
    counterparty: result("counterparty"),
  };
  const counted: readonly Field[] = payment ? FIELDS : ["direction"];
  const blockedBy = counted.filter((field) => fields[field] !== "right");
  if (fields.accountTail === "wrong" && showsMore(gold.accountTail, reading.accountTail)) {
    notes.push("accountTail has digits that the message doesn't show");
  }
  if (
    !ignored &&
    fields.accountTail === "right" &&
    isShorter(gold.accountTail, reading.accountTail)
  ) {
    notes.push("accountTail has 3 digits where the message shows more");
  }
  return { coreExact: blockedBy.length === 0, blockedBy, fields, notes };
}

/** Whether the words of `short` stand together in `long`, which has at most three words more. */
function containsWords(long: string[], short: string[]): boolean {
  if (long.length - short.length > 3) return false;
  return long.some((_, at) => short.every((word, i) => word === long[at + i]));
}

/**
 * The counterparty result if a longer or shorter name also counted: one name contains the other as
 * whole words, and has at most three words more. The shorter needs at least 3 characters. It is
 * reported beside the score and never changes it.
 */
export function lenientCounterparty(gold: Gold, reading: Reading): FieldResult {
  const strict = scoreMessage(gold, reading).fields.counterparty;
  if (strict !== "wrong" || typeof reading.counterparty !== "string") return strict;
  const given = nameParts(reading.counterparty);
  const contained = gold.counterparty.map(nameParts).some((form) => {
    const [short, long] = form.length < given.length ? [form, given] : [given, form];
    return [...short.join("")].length >= 3 && containsWords(long, short);
  });
  return contained ? "right" : "wrong";
}

/**
 * How many words a reading shares with the closest accepted form, from 0 to 1: twice the shared
 * words over the words on both sides. It is reported beside the score and never changes it.
 */
export function counterpartyOverlap(accepted: string[], given: string | null): number {
  const words = typeof given === "string" ? nameWords(given) : [];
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

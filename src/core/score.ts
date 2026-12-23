import {
  accountDigits,
  GENERIC_WORDS,
  nameKey,
  nameParts,
  nameWords,
  withoutNoise,
} from "./normalise.ts";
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
/** The `kind` of a message that reports two payments. A label can hold only one. */
export const TWO_PAYMENTS = "two-payments";

export function isScored({ kind }: Pick<Message, "kind">): boolean {
  return kind !== EXACT_COPY && kind !== TWO_PAYMENTS;
}

/** Set apart the messages that can't be scored, so that a report can say how many there were. */
export function separateUnscored(messages: Message[]): {
  scored: Message[];
  unscored: Message[];
} {
  return {
    scored: messages.filter(isScored),
    unscored: messages.filter((message) => !isScored(message)),
  };
}

/**
 * Whether an account is right. All the digits that the message shows must match, and more would be
 * invented. A label of 4 digits may stand for a longer number, so then the last 4 are compared. If the
 * tool returned only 3, the last 3 are compared, and the account is "shorter".
 */
function compareAccount(labels: string[], given: string): "same" | "shorter" | "more" | "other" {
  const digits = accountDigits(given);
  const four = labels.filter((label) => label.length === 4);
  if (labels.includes(digits) || four.includes(digits.slice(-4))) return "same";
  if (digits.length === 3 && four.some((label) => label.endsWith(digits))) return "shorter";
  return labels.some((label) => label.length < 4 && digits.endsWith(label)) ? "more" : "other";
}

const isDirection = (value: unknown) => value === "debit" || value === "credit" || value === "none";
const isPaise = (value: unknown) => typeof value === "number" && withoutNoise(value) >= 0;
const isText = (value: unknown) => typeof value === "string";

/** What a tool's value must be, if it gives one. */
const USABLE: Record<Field, { test: (value: unknown) => boolean; rule: string }> = {
  direction: { test: isDirection, rule: "must be debit, credit or none" },
  amountPaise: { test: isPaise, rule: "must be whole paise, 0 or more" },
  accountTail: { test: isText, rule: "must be text" },
  counterparty: { test: isText, rule: "must be text" },
};

const isBlank = (value: unknown) =>
  value === null || value === undefined || (typeof value === "string" && value.trim() === "");

/** Whether a tool gave anything for a field. A direction of "none" is nothing too. */
function isGiven(field: Field, value: unknown): boolean {
  if (isBlank(value) || (field === "direction" && value === "none")) return false;
  return !(field === "counterparty" && typeof value === "string" && nameKey(value) === "");
}

/** A slip in our own labels must stop the run, not count for or against a tool. */
function assertLabel(gold: Gold): void {
  if (!isDirection(gold.direction)) throw new Error("a label has an unknown direction");
  if (gold.direction === "none") return;
  if (
    gold.amountPaise !== null &&
    !(Number.isSafeInteger(gold.amountPaise) && gold.amountPaise >= 0)
  ) {
    throw new Error("a label's amount must be whole paise");
  }
  if (!gold.accountTail.every((digits) => /^\d{2,4}$/.test(digits))) {
    throw new Error("a label's account must be 2 to 4 digits");
  }
  if (gold.counterparty.some((form) => nameKey(form) === "")) {
    throw new Error("a label's counterparty must not be blank");
  }
}

/** A tool that crashed or hung gave no answer. That is wrong, even if "nothing" was the right answer. */
function failure({ offered }: Reading, reason: string, counted: readonly Field[]): Score {
  const result = (field: Field) => (offered.includes(field) ? "wrong" : "not-offered");
  const fields: Record<Field, FieldResult> = {
    direction: result("direction"),
    amountPaise: result("amountPaise"),
    accountTail: result("accountTail"),
    counterparty: result("counterparty"),
  };
  return { coreExact: false, blockedBy: [...counted], fields, notes: [`no answer: ${reason}`] };
}

export function scoreMessage(gold: Gold, reading: Reading): Score {
  assertLabel(gold);
  const payment = gold.direction !== "none";
  const counted: readonly Field[] = payment ? FIELDS : ["direction"];
  if (reading.failed !== undefined) return failure(reading, reading.failed, counted);
  // Whether the message has a value for the field, and whether a usable value matches it.
  const expected: Record<Field, boolean> = {
    direction: payment,
    amountPaise: payment && gold.amountPaise !== null,
    accountTail: payment && gold.accountTail.length > 0,
    counterparty: payment && gold.counterparty.length > 0,
  };
  const account = () => compareAccount(gold.accountTail, reading.accountTail ?? "");
  const matches: Record<Field, () => boolean> = {
    direction: () => gold.direction === reading.direction,
    amountPaise: () => gold.amountPaise === withoutNoise(reading.amountPaise ?? Number.NaN),
    accountTail: () => ["same", "shorter"].includes(account()),
    counterparty: () =>
      gold.counterparty.some((form) => nameKey(form) === nameKey(reading.counterparty ?? "")),
  };
  // A tool that leaves the direction blank may mean "none", but not if it reports other values.
  const blank = isBlank(reading.direction);
  const unclear =
    blank && FIELDS.some((field) => field !== "direction" && isGiven(field, reading[field]));
  // Values that come with "none" record nothing, so they do no harm on a message that is none.
  const ignored = !payment && (reading.direction === "none" || (blank && !unclear));

  const notes: string[] = [];
  const result = (field: Field): FieldResult => {
    const value = reading[field];
    const given = isGiven(field, value);
    const usable = field === "direction" && unclear ? false : !given || USABLE[field].test(value);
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
  const blockedBy = counted.filter((field) => fields[field] !== "right");
  if (expected.accountTail && ["right", "wrong"].includes(fields.accountTail)) {
    const compared = typeof reading.accountTail === "string" ? account() : "other";
    if (compared === "more") notes.push("accountTail has digits that the message doesn't show");
    if (compared === "shorter") notes.push("accountTail has 3 digits where the message shows more");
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
 * whole words, and has at most three words more. The shorter needs at least 3 characters and a word that
 * isn't generic. It is reported beside the score and never changes it.
 */
export function lenientCounterparty(gold: Gold, reading: Reading): FieldResult {
  const strict = scoreMessage(gold, reading).fields.counterparty;
  if (strict !== "wrong" || typeof reading.counterparty !== "string") return strict;
  const given = nameParts(reading.counterparty);
  const contained = gold.counterparty.map(nameParts).some((form) => {
    const [short, long] = form.length < given.length ? [form, given] : [given, form];
    const names = short.some((word) => !GENERIC_WORDS.has(word));
    return names && [...short.join("")].length >= 3 && containsWords(long, short);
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

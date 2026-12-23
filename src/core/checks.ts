/**
 * Four checks on what a tool made of a message. They look only at the text and the answer, never at the
 * label, so a page can run them too. They never change a score.
 */
import { plainDigits } from "./digits.ts";
import { accountDigits, nameKey, toPaise } from "./normalise.ts";
import type { Reading } from "./types.ts";

export const CHECKS = ["in-text", "whole-amount", "not-a-balance", "completed"] as const;
export type Check = (typeof CHECKS)[number];

export interface CheckResult {
  check: Check;
  /** "skipped" if the answer has nothing that the check could look at. */
  result: "passed" | "failed" | "skipped";
  /** What is wrong, for a check that failed. */
  reason?: string;
}

const MARKER = String.raw`(?:rs\.?|inr|rupees?|₹|₨|रु\.?|रू\.?|रुपये|रुपए)`;
// A number that isn't part of a longer one, a date, a time or an ID.
const NUMBER = /(?<![\p{L}\d*][/:.,-]?)\d[\d,]*(?:\.\d+)?(?![/:-]?\d)/gu;
const WITH_MARKER = new RegExp(String.raw`(?<!\p{L})${MARKER}[\s:]*(\d[\d,]*(?:\.\d+)?)`, "giu");

interface Written {
  start: number;
  end: number;
}

/** Where the text writes an amount as a whole number, such as "1,200.00" for 120000 paise. */
function placesOf(paise: number, text: string): Written[] {
  const places: Written[] = [];
  for (const { index, 0: match } of text.matchAll(NUMBER)) {
    const number = match.replace(/,+$/, "");
    if (toPaise(number) === paise) places.push({ start: index, end: index + number.length });
  }
  for (const match of text.matchAll(WITH_MARKER)) {
    const number = (match[1] ?? "").replace(/,+$/, "");
    const start = match.index + match[0].lastIndexOf(match[1] ?? "");
    if (toPaise(number) === paise && !places.some((place) => place.start === start))
      places.push({ start, end: start + number.length });
  }
  return places;
}

/** Whether each value stands in the text somehow. Cut-off digits still do, so the next check is stricter. */
function inText(text: string, reading: Reading): string | null {
  const { amountPaise, accountTail, counterparty } = reading;
  const digits = text.replace(/(?<=\d),(?=\d)/g, "");
  if (amountPaise !== null) {
    // 1250 for 12.50 rupees. Decimals that are zero are often left out.
    const rupees = String(Math.floor(amountPaise / 100));
    const cents = String(amountPaise % 100).padStart(2, "0");
    const forms = [`${rupees}.${cents}`, `${rupees}.${cents.replace(/0$/, "")}`];
    if (!(cents === "00" ? [rupees] : forms).some((form) => digits.includes(form)))
      return "the amount isn't in the message";
  }
  if (accountTail !== null && !digits.includes(accountDigits(accountTail)))
    return "the account isn't in the message";
  if (counterparty !== null && !nameKey(text).includes(nameKey(counterparty)))
    return "the name isn't in the message";
  return null;
}

// The words that a bank puts on a balance, a limit or a bill, also in Hindi and shortened.
const OTHER_MONEY =
  /(?<!\p{L})(?:(?:avl|avbl|available|a\/c|ac|clear|total|current)?\.?\s*bal(?:ance)?|limit|lmt|due|outstanding|बैलेंस|शेष|लिमिट|सीमा|बकाया|देय)(?!\p{L}|\p{M})/iu;
// Another amount, a line, a sentence or a comma ends what belongs to an amount.
const BREAK = /[\n;!?|]|,\s|(?<!\b(?:rs|re|no|avl|avbl|bal|lmt|रु|रू))\.(?=\s|$)|।/giu;

/** The words just before and after an amount. */
function beside(text: string, { start, end }: Written): string {
  const markerBefore = new RegExp(String.raw`(?<!\p{L})${MARKER}[\s:]*$`, "iu");
  const before = text.slice(0, start).replace(markerBefore, "");
  const after = text.slice(end).replace(new RegExp(String.raw`^\s*(?:/-)?\s*${MARKER}`, "iu"), "");
  const from = [...before.matchAll(BREAK)].at(-1);
  const until = after.search(BREAK);
  const near = before.slice(from === undefined ? 0 : from.index + from[0].length);
  // An amount in between belongs to the words before it.
  const ownWords = near.split(new RegExp(String.raw`(?<!\p{L})${MARKER}[\s:]*\d[\d,.]*`, "iu"));
  const words = (part: string) => part.trim().split(/\s+/);
  const last = words(ownWords.at(-1) ?? "").slice(-6);
  const next = words(until === -1 ? after : after.slice(0, until)).slice(0, 2);
  return `${last.join(" ")} | ${next.join(" ")}`;
}

const DONE =
  /(?<!\p{L})(?:debited|credited|spent|paid|sent|received|withdrawn|deposited|transferred|trf|deducted|charged|refunded|reversed|added|debit(?=\s+(?:by|of|for)\s)|credit(?=\s+(?:by|of|for)\s)|successful(?:ly)?|completed|kat\s?ga(?:ya|ye|yi)|kate|bheje|bheja|mile|mila|aa?ye|aaya|jama|nikale|nikala|डेबिट|क्रेडिट|जमा|निकाले|निकाली|भेजे|भेजा|मिले|प्राप्त|कटे|काटे|काटा|भुगतान)(?!\p{L}|\p{M})/iu;
const NOT_DONE =
  /(?<!\p{L})(?:declined|failed|failure|unsuccessful|rejected|cancelled|canceled|could\s?n[o']t|not\s+(?:been\s+)?(?:completed|processed|successful|debited|credited|done)|असफल|विफल|अस्वीकृत|रद्द|nahi\s+(?:hua|hui|ho|kata|kate))(?!\p{L}|\p{M})/iu;
// "Will be debited" hasn't happened, so its verb doesn't count as one of completion.
const TO_COME =
  /\b(?:will|shall|would|to)\s+(?:\w+\s+)?be\s+(?:\w+[\s-]+)?\w+(?:ed|en|id|nt)\b|(?:डेबिट|क्रेडिट|जमा|भुगतान)\s+(?:किया\s+जाएगा|की\s+जाएगी|किए\s+जाएंगे|हो\s+जाएगा|होगा|होगी|होंगे)/giu;

export function runChecks(text: string, reading: Reading): CheckResult[] {
  const plain = plainDigits(text).replace(/\p{Cf}/gu, "");
  const { direction, amountPaise, accountTail, counterparty } = reading;
  const usable = amountPaise === null || (Number.isSafeInteger(amountPaise) && amountPaise >= 0);
  const answer = (check: Check, looksAt: boolean, reason: () => string | null): CheckResult => {
    if (!looksAt || reading.failed !== undefined) return { check, result: "skipped" };
    const problem = usable ? reason() : "the amount isn't a number of paise";
    return problem === null
      ? { check, result: "passed" }
      : { check, result: "failed", reason: problem };
  };
  const places = usable && amountPaise !== null ? placesOf(amountPaise, plain) : [];
  const given = amountPaise !== null || accountTail !== null || counterparty !== null;

  return [
    answer("in-text", given, () => inText(plain, reading)),
    answer("whole-amount", amountPaise !== null, () =>
      places.length > 0 ? null : "no whole number in the message is this amount",
    ),
    // If the amount stands in two places, one that is free of such words is enough.
    answer("not-a-balance", amountPaise !== null, () =>
      places.length > 0 && places.every((place) => OTHER_MONEY.test(beside(plain, place)))
        ? "the amount stands beside a balance, a limit or a sum due"
        : null,
    ),
    answer("completed", direction === "debit" || direction === "credit", () => {
      if (NOT_DONE.test(plain)) return "the message says that it did not go through";
      return DONE.test(plain.replace(TO_COME, " ")) ? null : "no word says that it was completed";
    }),
  ];
}

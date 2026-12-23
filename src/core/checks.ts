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

const MARKER = String.raw`(?:rs\.?|re\.?|inr|rupees?|₹|₨|रु\.?|रू\.?|रुपये|रुपए)`;
const pattern = (source: string, flags = "iu") => new RegExp(source.normalize("NFC"), flags);
/** Whole words. `\b` doesn't know the letters of Hindi. */
const word = (words: string) => String.raw`(?<![\p{L}\p{M}])(?:${words})(?![\p{L}\p{M}])`;

const AMOUNT = String.raw`\d[\d,]*(?:\.\d+)?`;
// A number that isn't part of a longer one, a date, a time or an ID.
const NUMBER = pattern(String.raw`(?<![\p{L}\d*][/:.,-]?)${AMOUNT}(?![/:-]?\d)`, "gu");
/** Right after one of these, a number is an amount for certain. */
const LABEL = String.raw`(?<!\p{L})(?:${MARKER}|amt|amount|राशि)[\s:.]*`;
const LABELLED = pattern(`${LABEL}(${AMOUNT})`, "giu");
const UNITS = new Map(
  Object.entries({
    thousand: 1e3,
    हजार: 1e3,
    हज़ार: 1e3,
    lakh: 1e5,
    lac: 1e5,
    लाख: 1e5,
    crore: 1e7,
    करोड़: 1e7,
  }).map(([unit, size]) => [unit.normalize("NFC"), size]),
);
const UNIT = pattern(String.raw`^\s*(${[...UNITS.keys()].join("|")})s?(?![\p{L}\p{M}])`);
const MONTH = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
// Without a marker, a number after one of these is a reference, an account, a phone number or a year.
const OTHER_NUMBER = pattern(
  String.raw`(?<!\p{L})(?:ref|reference|rrn|utr|txn|transaction|upi|imps|neft|rtgs|order|bill|invoice|otp|code|call|sms|a/c|ac|acct|account|card|khata|खाता|खाते|संदर्भ|रेफ|ending|${MONTH})[\s.:#-]*(?:(?:no|number|id|in|with|नंबर|संख्या)[\s.:#-]*)*$`,
);
const DATE_OR_CODE = pattern(
  String.raw`^(?:\s*(?:${MONTH})|\s+(?:is|as)\s+(?:the\s+|your\s+)?otp)`,
);

interface Written {
  start: number;
  end: number;
}

/** Where the text writes an amount as a whole number, such as "1,200.00" for 120000 paise. */
function placesOf(paise: number, text: string): Written[] {
  const places = new Map<number, Written>();
  const add = (start: number, match: string) => {
    const number = match.replace(/,+$/, "");
    const end = start + number.length;
    const unit = UNIT.exec(text.slice(end));
    const value = Math.round(
      (toPaise(number) ?? Number.NaN) * (UNITS.get(unit?.[1]?.toLowerCase() ?? "") ?? 1),
    );
    if (value === paise) places.set(start, { start, end: end + (unit?.[0].length ?? 0) });
  };
  for (const { index, 0: match } of text.matchAll(NUMBER)) {
    const before = text.slice(0, index);
    if (OTHER_NUMBER.test(before) || DATE_OR_CODE.test(text.slice(index + match.length))) continue;
    add(index, match);
  }
  for (const { index, 0: match, 1: number = "" } of text.matchAll(LABELLED))
    add(index + match.length - number.length, number);
  return [...places.values()];
}

/** Whether each value stands in the text somehow. Cut-off digits still do, so the next check is stricter. */
function inText(text: string, reading: Reading, places: Written[]): string | null {
  const { amountPaise, accountTail, counterparty } = reading;
  const digits = text.replace(/(?<=\d),(?=\d)/g, "");
  if (amountPaise !== null && places.length === 0) {
    // 1250 for 12.50 rupees. Decimals that are zero are often left out.
    const rupees = String(Math.floor(amountPaise / 100));
    const cents = String(amountPaise % 100).padStart(2, "0");
    const forms = [`${rupees}.${cents}`, `${rupees}.${cents.replace(/0$/, "")}`];
    if (!(cents === "00" ? [rupees] : forms).some((form) => digits.includes(form)))
      return "the amount isn't in the message";
  }
  if (accountTail !== null) {
    const tail = accountDigits(accountTail);
    if (tail === "") return "the account has no digits";
    if (!digits.includes(tail)) return "the account isn't in the message";
  }
  if (counterparty !== null) {
    const name = nameKey(counterparty);
    if (name === "" || !nameKey(text).includes(name)) return "the name isn't in the message";
  }
  return null;
}

// Hindi and shortened words too. "Due to" gives a reason and is no sum.
const HELD = String.raw`(?:avl|avbl|avail|available|a/c|clear|total|current|credit|उपलब्ध)?\.?\s*(?:bal(?:ance)?|limit|lmt|baki|बैलेंस|शेष|लिमिट|सीमा|बाकी)|उपलब्ध\s+राशि`;
const OWED = String.raw`(?:due(?!\s+to(?![\p{L}\p{M}]))|outstanding|बकाया|देय)`;
const OTHER_MONEY = word(`${HELD}|${OWED}`);
// "Available: Rs.900". The word alone means other things elsewhere.
const AVAILABLE = pattern(String.raw`(?<!\p{L})(?:avl|avbl|avail|available)\.?\s*(?:is|:|-)?\s*$`);
// A line, a sentence or a comma ends what belongs to an amount.
const BREAK = pattern(
  String.raw`[\n;!?|]|,\s|(?<!(?<!\p{L})(?:rs|re|no|avl|avbl|bal|lmt|रु|रू))\.(?=\s|$)|।`,
  "giu",
);

// What says that money has moved.
const VERB =
  "debited|credited|spent|paid|sent|received|withdrawn|deposited|transferred|trf|deducted|charged|collected|refunded|reversed|added";
const PAYMENT = word(
  String.raw`${VERB}|debit(?!\s+card)|credit(?!\s+(?:card|limit))|payment|transaction|txn|purchase|withdrawal|transfer|refund`,
);
const IS_SO = String.raw`(?:is|are|now|hai|है|:|=|-)\s*$`;
const MOVED_AFTER = pattern(
  String.raw`^\s*(?:/-)?\s*(?:has|have|was|is|been|successfully|\s)*(?<!\p{L})(?:${VERB})(?!\p{L})`,
);

/** Whether the words before an amount say that it is a balance, a limit or a sum due. */
function otherBefore(before: string): boolean {
  const end = before.replace(pattern(String.raw`(?<!\p{L})${MARKER}[\s:]*$`), "");
  const from = [...end.matchAll(BREAK)].at(-1);
  const clause = end.slice(from === undefined ? 0 : from.index + from[0].length);
  // The words before an earlier amount belong to that one.
  const words = clause.split(pattern(String.raw`${LABEL}\d[\d,.]*`)).at(-1) ?? "";
  if (AVAILABLE.test(words)) return true;
  const last = [...words.matchAll(pattern(OTHER_MONEY, "giu"))].at(-1);
  if (last === undefined) return false;
  // "You have paid the bill due of", but not "Paid. Bill due".
  if (pattern(`^${word(OWED)}`).test(last[0]) && pattern(PAYMENT).test(words.slice(0, last.index)))
    return false;
  const between = words.slice(last.index + last[0].length);
  // "Balance after debit of" is about the debit, and "balance after debit is" about the balance.
  return !pattern(PAYMENT).test(between) || pattern(IS_SO).test(between);
}

const OWN_WORDS_AFTER = pattern(
  String.raw`^\s*(?:(?:is|are|was|now|still|the|your|as|total|min(?:imum)?|है)\s+){0,3}${OTHER_MONEY}`,
);
const NEXT_AMOUNT = pattern(
  String.raw`^[\s([{-]*(?:(?:and|&|और|aur)\s+)?(?:(?:the|your|ab|now|new)\s+)?(?:${OTHER_MONEY}[\s.:=-]*(?:is|now|hai|है|in\s+a/c\s+\S+)?[\s.:=-]*(?:${MARKER})[\s:]*\d|${word(HELD)}[\s.:=-]*(?:is|now)?[\s.:=-]*\d)`,
);

/** Whether the words after an amount say so. They may also belong to the next amount. */
function otherAfter(after: string): boolean {
  const rest = after.replace(pattern(String.raw`^\s*(?:/-)?\s*${MARKER}(?!\s*\d)`), "");
  return !NEXT_AMOUNT.test(rest) && OWN_WORDS_AFTER.test(rest);
}

function isOtherMoney(text: string, { start, end }: Written): boolean {
  const after = text.slice(end);
  if (MOVED_AFTER.test(after)) return false;
  return otherBefore(text.slice(0, start)) || otherAfter(after);
}

const DONE = pattern(
  word(
    String.raw`${VERB}|debit(?=\s+(?:by|of|for)\s)|credit(?=\s+(?:by|of|for)\s)|successful(?:ly)?|completed|processed|done|kat\s?ga(?:ya|ye|yi)|kate|kata|bheje|bheja|mile|mila|aa?ye|aaya|aa\s?ga(?:ya|ye|yi)|jama|nikale|nikala|diye|diya|hue|hua|hui|ho\s?ga(?:ya|ye|yi|e)|डेबिट|क्रेडिट|जमा|निकाले|निकाली|भेजे|भेजा|मिले|मिला|प्राप्त|कटे|कट\s+ग(?:ए|ये|या|यी)|काटे|काटा|भुगतान|आए|आये|आया|दिए|दिये|दिया|हुए|हुआ|हो\s+ग(?:ए|ये|या|यी)`,
  ),
);
// A noun with its amount, as in "Purchase of Rs.90 at". A password or a request names one as well.
const DEAL = pattern(
  String.raw`(?<!\p{L})(?:transaction|txn|purchase|(?:cash\s+)?withdrawal|spend)\s+(?:of|for)\s+${LABEL}\d`,
);
const ASKED = pattern(
  word(
    "otp|one[\\s-]time\\s+password|code|pin|password|request(?:s|ed)?|approve|confirm|initiated|pending|due|attempt|ओटीपी",
  ),
);
const FAILED = "declined|fail(?:ed|s|ure)?|unsuccessful|rejected|cancell?ed|unpaid|dishonou?red";
const DID_NOT = pattern(
  word(
    String.raw`${FAILED}|could\s?n[o']t|cannot\s+be\s+(?:completed|processed)|cheque\s+(?:\S+\s+){0,3}returned|not\s+(?:yet\s+)?(?:been\s+|be\s+)?(?:completed|processed|successful|debited|credited|received|paid)|असफल|विफल|अस्वीकृत|रद्द|नहीं\s+(?:हो|हुआ|हुए|हुई|कटे|किया)|nahi\s+(?:hua|hue|hui|ho|kata|kate)`,
  ),
);
/** Words that say what a payment is about, or what to do if something goes wrong. They aren't its result. */
const ASIDES = [
  // "for your failed transaction", "against the cancelled order"
  String.raw`(?<!\p{L})(?:for|against|of|from|on|towards)\s+(?:(?:a|an|the|your)\s+)?(?:${FAILED})\s+(?:\w+\s+)?(?:txn|transaction|payment|order|booking|ticket|trip|purchase|transfer|debit|mandate)s?(?!\p{L})`,
  // "as your UPI txn failed"
  String.raw`(?<!\p{L})(?:as|because|since)\s[^.,;\n]*?(?:${FAILED})(?!\p{L})`,
  // "If not received, call"
  String.raw`(?<!\p{L})(?:if|in\s+case|agar|yadi|अगर|यदि)\s(?:[^.;\n।]|\.(?=\S))*`,
].map((source) => pattern(source, "giu"));
/** What hasn't happened yet. Its verb doesn't count as one of completion. */
const TO_COME = [
  String.raw`(?<!\p{L})(?:will|shall|would|to|can|may|must)\s+(?:\w+\s+)?(?:be|get)\s+(?:\w+[\s-]+)?\w+(?:ed|en|id|nt|wn)(?!\p{L})`,
  String.raw`(?<!\p{L})(?:\w+\s+){0,2}(?:ja(?:yega|yegi|yenge|ega|egi|enge)|hoga|hogi|honge)(?!\p{L})`,
  String.raw`(?:[\p{L}\p{M}]+\s+){1,2}(?:जाएगा|जाएगी|जाएंगे|जाएँगे|जायेगा|जायेंगे|होगा|होगी|होंगे)`,
].map((source) => pattern(source, "giu"));

const without = (text: string, parts: RegExp[]) =>
  parts.reduce((rest, part) => rest.replace(part, " "), text);

function notCompleted(text: string, name: string | null): string | null {
  // A shop may be called "Failed Stores". But "ASHA was declined" is no name.
  const own = name !== null && name.length > 2 && !/\b(?:was|is|has|been|not)\b/i.test(name);
  const main = without(own ? text.replaceAll(name, " ") : text, ASIDES);
  if (DID_NOT.test(main)) return "the message says that it did not go through";
  const happened = without(main, TO_COME);
  if (DONE.test(happened)) return null;
  const deal = happened.split(/[\n;!?।]|\.\s/).some((part) => DEAL.test(part) && !ASKED.test(part));
  return deal ? null : "no word says that it was completed";
}

export function runChecks(text: string, reading: Reading): CheckResult[] {
  const plain = plainDigits(text.normalize("NFC")).replace(/\p{Cf}/gu, "");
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
    answer("in-text", given, () => inText(plain, reading, places)),
    answer("whole-amount", amountPaise !== null, () =>
      places.length > 0 ? null : "no whole number in the message is this amount",
    ),
    // If the amount stands in two places, one that is free of such words is enough.
    answer("not-a-balance", amountPaise !== null, () =>
      places.length > 0 && places.every((place) => isOtherMoney(plain, place))
        ? "the amount stands beside a balance, a limit or a sum due"
        : null,
    ),
    answer("completed", direction === "debit" || direction === "credit", () =>
      notCompleted(plain, counterparty && plainDigits(counterparty.normalize("NFC"))),
    ),
  ];
}

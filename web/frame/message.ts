/** What happens to a message before any tool reads it. */
import { plainDigits } from "../../src/core/digits.ts";

/** Several times as long as any bank message we know. */
export const LONGEST = 2000;

export function cut(text: string): string {
  // Some signs take two places, and the limit may fall between them.
  return text.slice(0, LONGEST).replace(/[\ud800-\udbff]$/, "");
}

/** Stands for one hidden digit. Banks hide digits behind other signs, so it can't be mistaken for one of theirs. */
export const HIDDEN = "●";

const CODE_WORD =
  /otp|one[\s-]?time[\s-]?(?:password|pin|passcode|code)|(?:verification|security|login)\s+code|passcode|ओटीपी|वन\s?टाइम\s+पासवर्ड|सत्यापन\s+कोड/iu;
/** A hidden digit counts too. Otherwise a password that somebody types would show its end. */
const DIGIT = `[\\d०-९${HIDDEN}]`;
/** 4 to 8 digits, or two groups of three. They must stand alone and not be a part of a date, a time or an amount. */
const CODE = new RegExp(
  String.raw`(?<!${DIGIT}|${DIGIT}[\s.,:/-]|[*x.])(?:${DIGIT}{3}[ -]${DIGIT}{3}|${DIGIT}{4,8})(?![\p{L}\p{M}]|[\s.,:/-]?${DIGIT})`,
  "giu",
);
/** After one of these, a number is an amount, an account, a phone number or a year. */
const NOT_A_CODE =
  /(?:rs\.?|inr|rupees|₹|रु\.?|राशि|a\/c|acct?|account|khata|खाते|खाता|card|कार्ड|ending|with|call|ref|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[\s:.#-]*$/iu;

/** Put a sign in place of each digit of a one-time password. Its length stays, so everything else keeps its place. */
export function hideCode(text: string): string {
  if (!CODE_WORD.test(text)) return text;
  return text.replace(CODE, (code: string, at: number) =>
    NOT_A_CODE.test(text.slice(0, at)) ? code : code.replace(/[\d०-९]/g, HIDDEN),
  );
}

/** What the tools get. They see that there is a number, but not which. */
export const forTools = (text: string): string =>
  CODE_WORD.test(text) ? text.replaceAll(HIDDEN, "0") : text;

const AMOUNT = /(?:rs\.?|inr|₹|रु\.?)\s*(\d[\d,]*(?:\.\d{1,2})?)/iu;
const MOVED =
  /debited|credited|spent|paid|sent|received|withdrawn|deposited|transferred|refunded|bheje|nikale|kat(?:e|a)?\s+ga|jama|काटे|कटे|जमा|भेजे|निकाले|मिले/iu;
/** A new line, or a full stop before something that can begin a sentence. "Rs. 90" isn't an end. */
const SENTENCE_END = /[\n।!?;]|\.\s+(?=[\p{Lu}\p{Script=Devanagari}₹]|rs|inr)/u;

/** Whether two sentences each say that an amount was paid, and not the same one. A balance has no such verb. */
export function showsTwoPayments(text: string): boolean {
  const paid = new Set<string>();
  for (const sentence of plainDigits(text).split(SENTENCE_END)) {
    const amount = AMOUNT.exec(sentence)?.[1];
    if (amount !== undefined && MOVED.test(sentence)) paid.add(amount);
  }
  return paid.size > 1;
}

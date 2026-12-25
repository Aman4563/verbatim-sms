/** What happens to a message before any tool reads it. */
import { plainDigits } from "../../src/core/digits.ts";

/** Several times as long as any bank message we know. */
export const LONGEST = 2000;

export function cut(text: string): string {
  // Some signs take two places, and the limit may fall between them.
  return text.slice(0, LONGEST).replace(/[\ud800-\udbff]$/, "");
}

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

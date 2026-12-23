import { plainDigits } from "./digits.ts";

const MARKER = String.raw`(?:rs\.?|re\.?|inr|rupees?|₹|₨|रु\.?|रू\.?|रुपये|रुपए)`;
// Plain digits, Indian groups (1,23,456) or groups of three (123,456).
const RUPEES = String.raw`\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+`;
const AMOUNT = new RegExp(
  String.raw`^\s*(?:${MARKER}[\s:]*)?(${RUPEES})(?:\.(\d{1,2}))?\.?\s*(?:\/-)?\s*(?:${MARKER})?\s*(?:only)?\.?\s*$`,
  "i",
);

/** Characters that take no space on screen: joiners, direction marks and the like. */
const INVISIBLE = /\p{Cf}|[\ufe00-\ufe0f]/gu;

/**
 * An amount as written, in paise. Null if the text is anything more or less than one amount: a unit
 * such as "lakh", a sign, a cut-off group or a third decimal is never guessed at.
 */
export function toPaise(text: string): number | null {
  const [, rupees, decimals = ""] = AMOUNT.exec(plainDigits(text.replace(INVISIBLE, ""))) ?? [];
  if (rupees === undefined) return null;
  // Joining the digits avoids fractions, which can't hold values such as 1.10 exactly.
  const paise = Number(rupees.replaceAll(",", "") + decimals.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** The nearest whole number, if the rest is only noise from decimal arithmetic. Otherwise NaN. */
export function withoutNoise(value: number): number {
  const whole = Math.round(value);
  // Large numbers are stored less finely, so the noise grows with them.
  const noise = Math.max(1e-4, Math.abs(value) * 1e-15);
  // Adding 0 turns -0 into 0.
  return Number.isSafeInteger(whole) && Math.abs(value - whole) < noise ? whole + 0 : Number.NaN;
}

/**
 * A tool's amount in rupees, as a number or as text, in paise. Adapters must use this. Null if the tool
 * gave no amount. NaN if it gave something that isn't one, so that scoring counts it as wrong.
 */
export function rupeesToPaise(rupees: unknown): number | null {
  if (rupees === null || rupees === undefined) return null;
  if (typeof rupees === "number") return withoutNoise(rupees * 100);
  if (typeof rupees !== "string") return Number.NaN;
  return rupees.trim() === "" ? null : (toPaise(rupees) ?? Number.NaN);
}

/**
 * The last digits of an account or card number. Text after them, such as "(Savings)", is ignored. Empty
 * if there are none, or if a mask follows, because the last digits are then hidden.
 */
export function accountDigits(text: string): string {
  const [, digits = "", after = ""] =
    /(\d+)(\D*)$/.exec(plainDigits(text.replace(INVISIBLE, ""))) ?? [];
  return /^[\s-]*(?:[x*•#]{2}|x(?!\p{L}))/iu.test(after) ? "" : digits;
}

/** Write apostrophes, quotes, dashes and "and" in one way, and drop invisible characters. */
function plainName(text: string): string {
  return (
    text
      .normalize("NFC")
      .replace(INVISIBLE, "")
      .replace(/[\u2018\u2019\u201b\u02bc\u2032\uff07`\u00b4]/g, "'")
      .replace(/[\u201c\u201d\u201f\u2033\uff02]/g, '"')
      .replace(/[\p{Pd}\u2212]/gu, "-")
      .toLowerCase()
      // Only a word of its own between two others: not the end of "Anand", and not a lone "and".
      .replace(/(?<=\S\s+)and(?=\s+\S)/g, "&")
  );
}

/** Drop punctuation and symbols around a name. Letters, digits and Hindi vowel signs stay. */
function trimName(text: string): string {
  return text.replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, "");
}

/**
 * Two names are the same if their keys are: case, spacing and outer punctuation don't count, and "and" is the
 * same as "&".
 */
export function nameKey(text: string): string {
  return trimName(plainName(text)).replace(/\s+/g, "");
}

/** The words of a name, in the form that `nameKey` compares. */
export function nameWords(text: string): string[] {
  return plainName(text)
    .split(/\s+/)
    .map(nameKey)
    .filter((word) => word !== "");
}

/**
 * The words of a name, also split at punctuation. The part of a payment ID after "@" names a bank, so
 * it is left out: "swiggy@examplebank" has one word.
 */
export function nameParts(text: string): string[] {
  const name = plainName(text).replace(/@[\p{L}\p{N}._-]*/gu, " ");
  return name.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
}

/** Words that many names share, so they don't identify anyone. */
export const GENERIC_WORDS: ReadonlySet<string> = new Set(
  `a an and at by for from in of on the to via
  pvt private ltd limited llp inc co company corp corporation group enterprise enterprises
  india indian bharat national international
  bank banking account card upi neft imps rtgs wallet payment payments pay merchant
  store stores shop mart retail online services service solutions technologies traders trading
  mr mrs ms dr shri smt
  बैंक लिमिटेड प्राइवेट इंडिया भारत को से का की के में श्री श्रीमती`
    .trim()
    .split(/\s+/),
);

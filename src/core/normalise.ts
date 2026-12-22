const MARKER = String.raw`(?:rs\.?|re\.?|inr|rupees?|₹|₨|रु\.?|रू\.?|रुपये|रुपए)`;
// Plain digits, Indian groups (1,23,456) or groups of three (123,456).
const RUPEES = String.raw`\d+|\d{1,2}(?:,\d{2})*,\d{3}|\d{1,3}(?:,\d{3})+`;
const AMOUNT = new RegExp(
  String.raw`^\s*(?:${MARKER}\s*)?(${RUPEES})(?:\.(\d{1,2}))?\s*(?:\/-)?\s*(?:${MARKER})?\s*$`,
  "i",
);

function plainDigits(text: string): string {
  return text.replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966));
}

/**
 * An amount as written, in paise. Null if the text is anything more or less than one amount: a unit
 * such as "lakh", a sign, a cut-off group or a third decimal is never guessed at.
 */
export function toPaise(text: string): number | null {
  const [, rupees, decimals = ""] = AMOUNT.exec(plainDigits(text)) ?? [];
  if (rupees === undefined) return null;
  // Joining the digits avoids fractions, which can't hold values such as 1.10 exactly.
  const paise = Number(rupees.replaceAll(",", "") + decimals.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** The unmasked digits at the end of an account or card number. Empty if there are none. */
export function accountDigits(text: string): string {
  return /(\d+)[\s.,;:)\]]*$/.exec(plainDigits(text))?.[1] ?? "";
}

/** Drop punctuation and symbols around a name. Letters, digits and Hindi vowel signs stay. */
function trimName(text: string): string {
  return text.replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, "");
}

/** Two names are the same if their keys are: case, spacing and outer punctuation don't count. */
export function nameKey(text: string): string {
  return trimName(text.normalize("NFC").toLowerCase()).replace(/\s+/g, "");
}

/** The words of a name, in the form that `nameKey` compares. */
export function nameWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map(nameKey)
    .filter((word) => word !== "");
}

/** The words of a name, also split at punctuation: "swiggy@examplebank" has two. */
export function nameParts(text: string): string[] {
  // The last two characters join Hindi letters and are invisible.
  return (
    text
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}\u200c\u200d]+/gu) ?? []
  );
}

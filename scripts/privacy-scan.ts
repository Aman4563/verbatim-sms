/**
 * Fail if a file holds something that could belong to a real person: an Indian mobile number, an
 * email address, a card number or a payment ID.
 *
 * Usage: node scripts/privacy-scan.ts
 *
 * Invented values have forms that pass: phone numbers that start with 5, payment IDs that end in
 * "@examplebank" or have the form of those in our messages (letters, "test", four digits and a listed
 * ending), and addresses under ".example". It cannot recognise names, account numbers or
 * landline numbers, and it reads files, not commit messages.
 */
import { plainDigits } from "../src/core/digits.ts";
import { ID_ENDINGS } from "../src/messages/values.ts";
import { OWNER_EMAILS } from "./authors.ts";
import { lineOf, publicFiles, report } from "./files.ts";

export type Pattern = "mobile" | "email" | "card" | "payment-id";

/** Where something was found. The value itself is left out, so a log never repeats it. */
export interface Finding {
  pattern: Pattern;
  line: number;
}

// Spaces, dots, brackets and hyphens that may stand between groups of digits.
const GAP = "[ .()-]{1,4}";
// Neither may start or end inside a longer number, or start in a decimal fraction.
const START = String.raw`(?<!\d|\d\.)`;
const END = String.raw`(?!\d)`;
const COUNTRY = String.raw`(?:(?:\+|00)?91(?:${GAP})?|0[ (-]{0,2})?`;
const MOBILE = new RegExp(`${START}${COUNTRY}(?=[6-9])((?:\\d(?:${GAP})?){9}\\d)${END}`, "g");
// 12 digits right after one of these are a payment reference, even if they start with 91.
const REFERENCE =
  /(?<![\p{L}\p{N}])(?:ref|reference|rrn|utr|txn|transaction)(?: ?(?:no|number|id))?[ .:#-]*$/iu;
const IP_ADDRESS = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$/;
const DECIMAL = /^\d+\.\d+$/;
const CARD = new RegExp(
  String.raw`${START}(?:\d{4}(?:(?:${GAP})?\d{4}){3}|3[47]\d{2}(?:${GAP})?\d{6}(?:${GAP})?\d{5})${END}`,
  "g",
);
const FOUR_YEARS = /^(?:(?:19|20)\d\d\D*){4}$/;
// The name needs a letter or digit, so that the quote in '@scope/name' isn't taken for one.
const ADDRESS = /[\p{L}\p{M}\p{N}][._%+'-]*( ?)@([a-z][\w.-]*)(\/?)/giu;
/** A container image is pinned by its name and this. */
const IMAGE_DIGEST = /@sha256:[\da-f]{64}\b/g;
const FILE_HASH = /\b(?=\d*[a-f])[\da-f]{32,}\b/gi;

/** Domains set aside for examples, and the address GitHub uses for commits. */
const SAFE_DOMAIN =
  /(^|\.)(example(\.(com|net|org))?|test|invalid)$|^(users\.noreply\.)?github\.com$/;
const INVENTED_BANK = /^example[a-z]*$/;
// The payment IDs of our messages, whole. Anything before or after that could belong to an ID or an
// address makes it another one, which is flagged.
const OUR_ID = new RegExp(
  String.raw`(?<![\p{L}\p{M}\p{N}._%+-])[a-z]{3,}test\d{4}@(?:${ID_ENDINGS.join("|")})(?![\p{L}\p{M}\p{N}_@-]|\.[\p{L}\p{N}])`,
  "gu",
);
// After a space, "@" also starts package names and code tags, so only known bank endings count.
const KNOWN_BANK =
  /^ok|bank$|^(?:ybl|ibl|axl|yapl|apl|upi|paytm|pt(?:axis|hdfc|sbi|yes)|sbi|icici|hdfc|axis|kotak|barodampay|pnb|cnrb|jio|airtel|freecharge|ikwik|wa(?:axis|hdfcbank|icici|sbi))$/;

function addressPattern(domain: string, spaced: boolean): Pattern | null {
  if (domain.includes(".")) return SAFE_DOMAIN.test(domain) ? null : "email";
  // The first two are version tags, such as "checkout@v7".
  if (domain.length < 2 || /^v\d/.test(domain) || INVENTED_BANK.test(domain)) return null;
  return spaced && !KNOWN_BANK.test(domain) ? null : "payment-id";
}

/** Write spaces, dashes, digits and "@" in one way, and drop invisible characters. */
function plainText(text: string): string {
  return plainDigits(text)
    .replace(/[^\S\r\n]/g, " ")
    .replace(/[\p{Pd}\u2212]/gu, "-")
    .replace(/\p{Cf}/gu, "")
    .replace(/%40|\uff20/gi, "@")
    .replace(IMAGE_DIGEST, "#")
    .replace(FILE_HASH, "#");
}

/** The runs of digits and dots that a match touches, in full. "1200" in "1200.000" gives all of it. */
function numbersAt(text: string, start: number, end: number): string[] {
  const before = /[\d.]*$/.exec(text.slice(0, start))?.[0] ?? "";
  const after = /^[\d.]*/.exec(text.slice(end))?.[0] ?? "";
  const whole = before + text.slice(start, end) + after;
  return whole.split(/[^\d.]+/).map((number) => number.replace(/^\.+|\.+$/g, ""));
}

/** Two or more decimals in a row, such as "850.000 1200.000". One alone could be a mobile number. */
function areDecimals(numbers: string[]): boolean {
  return numbers.length > 1 && numbers.every((number) => DECIMAL.test(number));
}

function isMobile(text: string, start: number, match: string, digits: string): boolean {
  if (/^91\d{10}$/.test(match) && REFERENCE.test(text.slice(0, start))) return false;
  const numbers = numbersAt(text, start, start + match.length);
  if (areDecimals(numbers) || numbers.some((number) => IP_ADDRESS.test(number))) return false;
  // After a country code, any gaps will do.
  if (/^(?:\+|00)?91/.test(match.slice(0, -digits.length))) return true;
  // Single spaces and hyphens may stand anywhere. Wider gaps and dots need longer groups.
  if (/^\d(?:[ -]?\d)*$/.test(digits)) return true;
  const [first = "", second = ""] = digits.split(/\D+/);
  return first.length >= 2 && second.length >= 3;
}

function mobiles(text: string): number[] {
  const found: number[] = [];
  const pattern = new RegExp(MOBILE);
  for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
    if (isMobile(text, match.index, match[0], match[1] ?? "")) found.push(match.index);
    // A number may still start inside what was turned down.
    else pattern.lastIndex = match.index + 1;
  }
  return found;
}

export function scanPrivacy(text: string): Finding[] {
  const found: { pattern: Pattern; index: number }[] = [];
  const plain = plainText(text);
  for (const { index, 0: card } of plain.matchAll(CARD)) {
    // Four years in a row are not a card.
    const harmless =
      FOUR_YEARS.test(card) || areDecimals(numbersAt(plain, index, index + card.length));
    if (!harmless) found.push({ pattern: "card", index });
  }
  for (const index of mobiles(plain)) found.push({ pattern: "mobile", index });
  // Covered up in the same length, so that places stay the same.
  const others = plain.replace(OUR_ID, (id) => "#".repeat(id.length));
  for (const match of others.matchAll(ADDRESS)) {
    const spaced = match[1] === " ";
    const domain = (match[2] ?? "").toLowerCase().replace(/[.-]+$/, "");
    // "install @scope/name" is a package.
    const pattern = spaced && match[3] === "/" ? null : addressPattern(domain, spaced);
    if (pattern !== null) found.push({ pattern, index: match.index });
  }
  return found
    .sort((a, b) => a.index - b.index)
    .map(({ pattern, index }) => ({ pattern, line: lineOf(plain, index) }));
}

/** The text without the values that we know belong in a file. */
function withoutKnown(path: string, text: string): string {
  // The owner's own address is public in every commit. The author check has to name it.
  if (path === "scripts/authors.ts")
    return OWNER_EMAILS.reduce((rest, email) => rest.replaceAll(email, "owner"), text);
  // A tool's note on the shape of a message, which has a placeholder and no payment ID.
  if (path === "src/tools/vendor/indian-bank-sms-parser.js")
    return text.replace(/(?<=from VPA )name\Wbank(?= \(UPI)/, "");
  // The scam messages have the start of a hash as their ID, and 12 such characters can hold ten digits in a row.
  if (/^results\/(?:messages|outcomes)\/scam-text(?:\/[\w-]+)?\.jsonl$/.test(path))
    return text.replace(/^(\{"id":")[\da-f]{12}(?=")/gm, "$1");
  return text;
}

/** What the scan reports for a file, one line for each finding. */
export const problemsIn = ({ path, text }: { path: string; text: string }): string[] =>
  scanPrivacy(withoutKnown(path, text)).map(({ pattern, line }) => `${path}:${line}: ${pattern}`);

if (import.meta.main) {
  const files = publicFiles();
  const problems = files.flatMap(problemsIn);
  report("privacy-scan", files.length, problems);
}

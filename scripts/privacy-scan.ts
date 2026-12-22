/**
 * Fail if a file holds something that could belong to a real person: an Indian mobile number, an
 * email address, a card number or a payment ID.
 *
 * Usage: node scripts/privacy-scan.ts
 *
 * Invented values have forms that pass: phone numbers that start with 5, payment IDs that end in
 * "@examplebank", and addresses under ".example". It cannot recognise names, account numbers or
 * landline numbers, and it reads files, not commit messages.
 */
import { plainDigits } from "../src/core/digits.ts";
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
// Without a gap, "91" and ten digits could be a payment reference, so that needs a plus or a gap.
const COUNTRY = String.raw`(?:(?:\+|00)91(?:${GAP})?|91${GAP}|0[ (-]{0,2})?`;
const MOBILE = new RegExp(
  // Any single spaces or hyphens, or wider gaps between groups of three or more digits.
  String.raw`${START}${COUNTRY}(?:[6-9](?:[ -]?\d){9}|(?=(?:\d(?:${GAP})?){10}${END})[6-9]\d+(?:${GAP}\d{3,}){1,2})${END}`,
  "g",
);
const CARD = new RegExp(
  String.raw`${START}(?:(\d{4})(?:${GAP})?(\d{4})(?:${GAP})?(\d{4})(?:${GAP})?(\d{4})|3[47]\d{2}(?:${GAP})?\d{6}(?:${GAP})?\d{5})${END}`,
  "g",
);
const YEAR = /^(?:19|20)\d\d$/;
const ADDRESS = /[\p{L}\p{M}\p{N}._%+'-]( ?)@([a-z][\w.-]*)(\/?)/giu;
const FILE_HASH = /\b(?=\d*[a-f])[\da-f]{32,}\b/gi;

/** Domains set aside for examples, and the address GitHub uses for commits. */
const SAFE_DOMAIN =
  /(^|\.)(example(\.(com|net|org))?|test|invalid)$|^(users\.noreply\.)?github\.com$/;
const INVENTED_BANK = /^example[a-z]*$/;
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
    .replace(FILE_HASH, "#");
}

export function scanPrivacy(text: string): Finding[] {
  const found: { pattern: Pattern; index: number }[] = [];
  let plain = plainText(text);
  // Blank out each card, so that part of it isn't also taken for a mobile number.
  plain = plain.replace(CARD, (card, ...rest) => {
    const groups = rest.slice(0, 4) as (string | undefined)[];
    if (groups.every((group) => group !== undefined && YEAR.test(group))) return card;
    found.push({ pattern: "card", index: rest[4] as number });
    return "#".repeat(card.length);
  });
  for (const { index } of plain.matchAll(MOBILE)) found.push({ pattern: "mobile", index });
  for (const match of plain.matchAll(ADDRESS)) {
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

if (import.meta.main) {
  const files = publicFiles();
  const problems = files.flatMap(({ path, text }) => {
    // The owner's own address is public in every commit. The author check has to name it.
    const checked =
      path === "scripts/authors.ts"
        ? OWNER_EMAILS.reduce((rest, email) => rest.replaceAll(email, "owner"), text)
        : text;
    return scanPrivacy(checked).map(({ pattern, line }) => `${path}:${line}: ${pattern}`);
  });
  report("privacy-scan", files.length, problems);
}

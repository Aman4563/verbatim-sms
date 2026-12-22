/**
 * Fail if a file holds something that could belong to a real person: an Indian mobile number, an
 * email address, a card number or a payment ID.
 *
 * Usage: node scripts/privacy-scan.ts
 *
 * Invented values have forms that pass: phone numbers that start with 5, payment IDs that end in
 * "@examplebank", and addresses under ".example". It cannot recognise names or account numbers.
 */
import { OWNER_EMAILS } from "./authors.ts";
import { lineOf, publicFiles, report } from "./files.ts";

export type Pattern = "mobile" | "email" | "card" | "payment-id";

/** Where something was found. The value itself is left out, so a log never repeats it. */
export interface Finding {
  pattern: Pattern;
  line: number;
}

// Neither may start or end inside a longer number, or start in a decimal fraction.
const MOBILE = /(?<!\d|\d\.)(?:\+?91[ -]?|0[ -]?)?[6-9](?:[ -]?\d){9}(?!\d)/g;
const CARD = /(?<!\d|\d\.)\d{4}([ -]?)\d{4}\1\d{4}\1\d{4}(?!\d)/g;
const ADDRESS = /[\w.+-]+@([a-z][\w.-]*)/gi;
const FILE_HASH = /\b(?=\d*[a-f])[\da-f]{32,}\b/gi;

/** Domains set aside for examples, and the address GitHub uses for commits. */
const SAFE_DOMAIN =
  /(^|\.)(example(\.(com|net|org))?|test|invalid)$|^(users\.noreply\.)?github\.com$/;
const INVENTED_BANK = /^example[a-z]*$/;

function addressPattern(domain: string): Pattern | null {
  if (domain.includes(".")) return SAFE_DOMAIN.test(domain) ? null : "email";
  // Shorter ones are version tags, such as "checkout@v7".
  return domain.length < 3 || INVENTED_BANK.test(domain) ? null : "payment-id";
}

export function scanPrivacy(text: string): Finding[] {
  const plain = text
    .replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
    .replace(FILE_HASH, "#");
  const found: { pattern: Pattern; index: number }[] = [];
  for (const { index } of plain.matchAll(MOBILE)) found.push({ pattern: "mobile", index });
  for (const { index } of plain.matchAll(CARD)) found.push({ pattern: "card", index });
  for (const match of plain.matchAll(ADDRESS)) {
    const domain = (match[1] ?? "").toLowerCase().replace(/[.-]+$/, "");
    const pattern = addressPattern(domain);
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

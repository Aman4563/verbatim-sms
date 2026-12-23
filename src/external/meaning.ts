/**
 * Messages that say the same in another language or in other words, or nearly so. They were found by
 * reading, by the AI assistant that wrote this file, and no person has checked them. A close call is in the
 * list. It holds IDs only.
 */

import { createHash } from "node:crypto";

/** Of the 152 messages that were written one by one: the end of each ID. */
export const HARD: readonly string[][] = [
  ["en-001", "en-002", "en-008", "hi-Latn-000", "hi-000", "hi-008", "ta-000", "ta-008"],
  ["en-010", "hi-Latn-002", "hi-Latn-008", "hi-001", "ta-001"],
  ["en-003", "en-004", "hi-Latn-003", "hi-002", "ta-002"],
  ["en-006", "hi-Latn-004", "hi-003", "ta-003"],
  ["en-009", "hi-Latn-005", "hi-004", "ta-004"],
  ["hi-Latn-007", "hi-006", "ta-006"],
  ["hi-Latn-001", "hi-007", "ta-007"],
  ["en-007", "hi-Latn-006", "hi-Latn-009", "hi-005", "hi-009", "ta-005", "ta-009"],
  ["en-012", "hi-Latn-010", "hi-010", "ta-010"],
  ["en-017", "hi-Latn-011", "hi-011", "ta-011"],
  ["en-013", "en-014", "hi-Latn-012", "hi-012", "ta-012"],
  ["en-016", "hi-Latn-013", "hi-013", "ta-013"],
  ["hi-Latn-014", "hi-014", "ta-014"],
  ["en-015", "hi-015", "ta-015"],
  ["en-018", "hi-Latn-016", "hi-016", "ta-016"],
  ["en-019", "hi-Latn-017", "hi-017", "ta-017"],
  ["hi-Latn-018", "hi-018", "ta-018"],
  ["en-021", "hi-Latn-019", "hi-019", "ta-019"],
  ["hi-020", "ta-020"],
  ["en-023", "hi-Latn-021", "hi-021", "ta-021"],
  ["en-025", "hi-Latn-022", "hi-022", "ta-022"],
  ["en-028", "hi-023", "ta-023"],
  ["hi-024", "ta-024"],
  ["en-024", "hi-Latn-024"],
  ["hi-Latn-025", "hi-025", "ta-025"],
  ["en-027", "hi-026", "ta-026"],
  ["hi-027", "ta-027"],
  ["en-029", "hi-Latn-028", "hi-028", "ta-028"],
  ["en-030", "hi-Latn-029"],
  ["hi-029", "ta-029"],
  ["hi-030", "ta-030"],
  ["en-032", "hi-Latn-031", "hi-031", "ta-031"],
  ["en-033", "hi-Latn-032", "hi-032", "ta-032"],
  ["hi-Latn-033", "hi-033", "ta-033"],
  ["hi-Latn-034", "hi-034", "ta-034"],
  ["en-034", "hi-Latn-035"],
  ["hi-035", "ta-035"],
  ["en-036", "hi-Latn-036", "hi-036", "ta-036"],
  ["en-037", "hi-Latn-037", "hi-037", "ta-037"],
];

/** Of the 58 originals of the payment corpus: the number that ends each ID. Copies go with their original. */
export const CORPUS: readonly string[][] = [
  // Money sent to somebody.
  ["001", "002", "003", "005", "006", "007", "018", "020", "022", "024", "058"],
  // Money that left an account, without saying to whom.
  ["004", "008", "009", "010"],
  // A card used at a shop.
  ["012", "013", "014", "015", "016", "017"],
  // Money that arrived.
  ["026", "027"],
  // A refund that arrived.
  ["030", "031"],
  // A payment that was reversed.
  ["034", "035"],
  // A balance.
  ["036", "037"],
  // A payment that failed.
  ["040", "041"],
  // A one-time password for a purchase.
  ["042", "043"],
  // A card bill that is due.
  ["046", "047"],
  // A payment that is still to come.
  ["048", "049", "050"],
];

/** A mark of each list, kept with the counts, so that a list can't change without new counts. */
export const listHash = (set: string): string | null => {
  const list = { "paisaparse-hard": HARD, "payment-corpus": CORPUS }[set];
  return list ? createHash("sha256").update(JSON.stringify(list)).digest("hex") : null;
};

const numbered = (lists: readonly string[][]) =>
  new Map(lists.flatMap((ids, i) => ids.map((id) => [id, String(i)] as const)));
const HARD_GROUP = numbered(HARD);
const CORPUS_GROUP = numbered(CORPUS);

/** The group of a message, or null if we know of none that says the same. */
export function meaningOf(
  set: string,
  { id, family, kind }: { id: string; family: string; kind: string },
): string | null {
  // One template per language and subject, such as "hi/atm/2". All 84 were read: each subject says nearly
  // the same in its four languages.
  if (set === "paisaparse-test") return family.split("/")[1] ?? null;
  // Fifteen messages, each in four languages under the same number.
  if (set === "paisaparse-warning") return /\d+$/.exec(id)?.[0] ?? null;
  if (set === "paisaparse-hard") return HARD_GROUP.get(id.replace(/^hard-/, "")) ?? null;
  if (set === "payment-corpus") return CORPUS_GROUP.get(/\d+$/.exec(family)?.[0] ?? "") ?? null;
  // Models wrote these in batches of one kind of scam and one language. Messages of a kind say much the same in
  // other words, and a translation shares the root of its original. The publisher names the kind.
  if (set === "scam-text") return kind;
  return null;
}

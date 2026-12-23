/**
 * Messages that say the same in another language or in other words, or nearly so. The translations were found by
 * reading, by the AI assistant that wrote this file, and no person has checked them. A close call is in the
 * list. It holds IDs only.
 */

/** Of the 152 messages that were written one by one: the end of each ID. */
export const HARD: readonly string[][] = [
  ["en-001", "hi-Latn-000", "hi-000", "ta-000"],
  ["en-010", "hi-Latn-002", "hi-001", "ta-001"],
  ["en-004", "hi-Latn-003", "hi-002", "ta-002"],
  ["en-006", "hi-Latn-004", "hi-003", "ta-003"],
  ["hi-Latn-005", "hi-004", "ta-004"],
  ["hi-Latn-006", "hi-005"],
  ["hi-Latn-007", "hi-006", "ta-006"],
  ["hi-Latn-001", "hi-007", "ta-007"],
  ["hi-008", "ta-008"],
  ["en-007", "hi-009", "ta-005"],
  ["hi-Latn-009", "ta-009"],
  ["hi-Latn-010", "hi-010", "ta-010"],
  ["en-017", "hi-Latn-011", "hi-011", "ta-011"],
  ["en-014", "hi-Latn-012", "hi-012", "ta-012"],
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
  ["en-032", "hi-031", "ta-031"],
  ["en-033", "hi-Latn-032", "hi-032", "ta-032"],
  ["hi-Latn-033", "hi-033", "ta-033"],
  ["hi-Latn-034", "hi-034", "ta-034"],
  ["en-034", "hi-Latn-035"],
  ["hi-035", "ta-035"],
  ["en-036", "hi-036", "ta-036"],
  ["en-037", "hi-Latn-037", "hi-037", "ta-037"],
];
const HARD_GROUP = new Map(HARD.flatMap((ids, i) => ids.map((id) => [`hard-${id}`, String(i)])));

/** The group of a message, or null if we know of none that says the same. */
export function meaningOf(set: string, { id, family }: { id: string; family: string }) {
  // One template per language and subject, such as "hi/atm/2". All 84 were read: each subject says nearly
  // the same in its four languages.
  if (set === "paisaparse-test") return family.split("/")[1] ?? null;
  // Fifteen messages, each in four languages under the same number.
  if (set === "paisaparse-warning") return /\d+$/.exec(id)?.[0] ?? null;
  if (set === "paisaparse-hard") return HARD_GROUP.get(id) ?? null;
  // Models wrote these in batches, one kind of scam and one language at a time, so messages of one kind and
  // language say much the same in other words. The publisher names both.
  if (set === "scam-text") return family;
  return null;
}

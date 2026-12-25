/** For a message whose right answer nobody knows: where the tools agree. Tools that agree can still all be wrong. */
import { accountDigits, nameKey } from "../../src/core/normalise.ts";
import type { Field, Reading } from "../../src/core/types.ts";
import { shown } from "./words.ts";

/** Two values with the same key say the same, however they are written. */
function keyOf(field: Field, reading: Reading): string | null {
  const value = shown(field, reading);
  if (value === null) return null;
  if (field === "accountTail") return accountDigits(value).slice(-4) || value;
  return field === "counterparty" ? nameKey(value) || value : value;
}

/** As it stands in the middle of a sentence. Of an account only the digits count, so only they are named. */
function inSentence(field: Field, value: string): string {
  if (field === "accountTail") return accountDigits(value) || value;
  return field === "direction" ? value[0]?.toLowerCase() + value.slice(1) : value;
}

export function agreementOn(field: Field, readings: readonly Reading[]): string {
  const asked = readings.filter(
    ({ offered, failed }) => failed === undefined && offered.includes(field),
  );
  const said = new Map<string, { value: string; count: number }>();
  for (const reading of asked) {
    const key = keyOf(field, reading);
    if (key === null) continue;
    const value = inSentence(field, shown(field, reading) ?? "");
    said.set(key, { value: said.get(key)?.value ?? value, count: (said.get(key)?.count ?? 0) + 1 });
  }
  const groups = [...said.values()].sort((a, b) => b.count - a.count);
  const [first, second] = groups;
  if (first === undefined) return "Nobody gives one";
  if (first.count === 1) {
    return groups.length === 1 ? `Only 1 of ${asked.length} gives one` : "No 2 agree";
  }
  if (first.count === second?.count)
    return groups
      .filter(({ count }) => count === first.count)
      .map(({ value, count }) => `${count} say ${value}`)
      .join(", ");
  if (first.count < asked.length) return `${first.count} of ${asked.length} say ${first.value}`;
  return `${asked.length === 2 ? "Both" : `All ${asked.length}`} say ${first.value}`;
}

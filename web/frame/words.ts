/** How a reading looks on the page. */
import { rupees } from "../../src/check/words.ts";
import { withoutNoise } from "../../src/core/normalise.ts";
import type { Direction, Field, Reading } from "../../src/core/types.ts";

export const FIELD_NAMES: Record<Field, string> = {
  direction: "Direction",
  amountPaise: "Amount",
  accountTail: "Account",
  counterparty: "Name",
};

/** A text can say anything, and a fake alert says that money came in. So that is never more than a claim. */
const DIRECTIONS: Record<Direction, string> = {
  debit: "Money out",
  credit: "Claims money in",
  none: "No payment",
};

/** A value in the words of the tool that gave it, or null if it gave none. */
export function shown(
  field: Field,
  { direction, amountPaise, accountTail, counterparty }: Reading,
): string | null {
  if (field === "direction") return DIRECTIONS[direction];
  if (field === "amountPaise") {
    if (amountPaise === null) return null;
    return Number.isNaN(withoutNoise(amountPaise)) ? "Not a number" : rupees(amountPaise);
  }
  const text = field === "accountTail" ? accountTail : counterparty;
  return text === null || text.trim() === "" ? null : text;
}

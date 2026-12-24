/**
 * What the small models have in common. They write nothing: each piece of a text gets a label, such as "B-account",
 * and the values are cut out of the text. This file must also work in a browser.
 */
import type { Span } from "../core/types.ts";

/** A model: rows of whole numbers by name go in, and rows of scores by name come out. */
export type Run = (
  inputs: Record<string, readonly number[]>,
) => Promise<Record<string, ArrayLike<number>>>;

/** A value that a model marked. Positions count characters, as in `[...text]`, and not halves of an emoji. */
export interface FieldSpan extends Span {
  field: string;
}

/** Whether a piece belongs to the span before it. Both have the same field. `inside` is a label with "I-". */
export type Joins = (last: Span, piece: Span, inside: boolean) => boolean;

/** The rule on the card of altslate small. A piece inside belongs to the last span however far away that is. */
const touching: Joins = (last, piece, inside) => inside || piece.start <= last.end + 1;

/** The first of the highest scores in one row. */
export function highest(scores: ArrayLike<number>, from: number, count: number): number {
  let best = 0;
  for (let i = 1; i < count; i += 1) {
    if ((scores[from + i] ?? 0) > (scores[from + best] ?? 0)) best = i;
  }
  return best;
}

/**
 * The marked values, in the order of the text. `logits` has one row for each piece and one score for each label,
 * `offsets` says where each piece starts and ends, and the first label means "nothing".
 */
export function readSpans(
  logits: ArrayLike<number>,
  offsets: readonly (readonly [start: number, end: number])[],
  labels: readonly string[],
  joins: Joins = touching,
): FieldSpan[] {
  if (logits.length !== offsets.length * labels.length) {
    throw new Error("the scores don't fit the pieces and the labels");
  }
  const spans: FieldSpan[] = [];
  for (const [i, [start, end]] of offsets.entries()) {
    const label = highest(logits, i * labels.length, labels.length);
    if (end <= start || label === 0) continue;
    const [, mark, field = ""] = /^([BI])-(.+)$/.exec(labels[label] ?? "") ?? [];
    const last = spans.at(-1);
    if (last?.field === field && joins(last, { start, end }, mark === "I")) last.end = end;
    else spans.push({ field, start, end });
  }
  return spans;
}

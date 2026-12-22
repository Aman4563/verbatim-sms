/** The parts of a message that a label can point at, and what differs between two messages. */
import { toPaise } from "../core/normalise.ts";
import type { Span } from "../core/types.ts";

const found = (text: string, pattern: RegExp): Span[] =>
  [...text.matchAll(pattern)].map((match) => ({
    start: match.index,
    end: match.index + match[0].length,
  }));

/** Every number that could be an amount. */
export const amountsIn = (text: string): Span[] =>
  found(text, /\p{Nd}+(?:,\p{Nd}+)*(?:\.\p{Nd}+)?/gu).filter(
    ({ start, end }) => toPaise(text.slice(start, end)) !== null,
  );

/**
 * Every run of two or more digits, or its last four. Numbers with a dot, a comma, a colon or a slash inside
 * are amounts, times and dates, so their parts are left out.
 */
export const accountsIn = (text: string): Span[] =>
  found(text, /(?<!\p{Nd}[.,:/])(?<!\p{Nd})\p{Nd}{2,}(?![.,:/]?\p{Nd})/gu).map(
    ({ start, end }) => ({
      start: Math.max(start, end - 4),
      end,
    }),
  );

/**
 * The words of a message. Slashes, dashes and brackets part them, so the name inside a bank's own string
 * can be picked. A dot or an "@" inside a word stays, as in a payment ID.
 */
export const wordsIn = (text: string): Span[] =>
  found(text, /[\p{L}\p{M}\p{N}](?:[\p{L}\p{M}\p{N}.@'’&_,+]*[\p{L}\p{M}\p{N}])?/gu);

/** The parts of `text` that `before` doesn't have in the same order, by whole words. */
export function changesFrom(before: string, text: string): Span[] {
  const pieces = (from: string) => from.match(/\s+|[^\s]+/gu) ?? [];
  const [old, now] = [pieces(before), pieces(text)];
  // The longest series of pieces that both share. common[i][j] counts it from piece i and j on.
  const common = Array.from({ length: old.length + 1 }, () =>
    new Array<number>(now.length + 1).fill(0),
  );
  const at = (i: number, j: number) => common[i]?.[j] ?? 0;
  for (let i = old.length - 1; i >= 0; i -= 1) {
    for (let j = now.length - 1; j >= 0; j -= 1) {
      const row = common[i];
      if (row !== undefined)
        row[j] = old[i] === now[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const changes: Span[] = [];
  let i = 0;
  let start = 0;
  for (let j = 0; j < now.length; j += 1) {
    const piece = now[j] ?? "";
    while (i < old.length && old[i] !== piece && at(i + 1, j) >= at(i, j + 1)) i += 1;
    if (i < old.length && old[i] === piece && at(i, j) === at(i + 1, j + 1) + 1) i += 1;
    else if (piece.trim() !== "") changes.push({ start, end: start + piece.length });
    start += piece.length;
  }
  return changes;
}

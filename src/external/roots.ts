/**
 * Which messages of an outside set count as one in an interval. The texts decide what is put together,
 * never a tool's answer. If in doubt, messages are put together, because that makes an interval wider.
 *
 * 1. Two messages share a wording if at least 60% of the longer one's words stand in the other in the same
 *    order, after amounts, dates, links and names that we know are masked, and so is the name that the publisher gives. Links chain: if A is like B and B
 *    like C, all three count as one. Our own sets count as overlapping only from 85%.
 * 2. No comparison of words can see a translation, or one message told in other words. `meaning.ts` says which
 *    messages are joined for that. This step only ever joins groups of the first one, and never splits any.
 * 3. A root holds only payments or only other messages, because an interval draws the two apart. This is the
 *    only step that looks at a label.
 */
import type { Span } from "../core/types.ts";
import { skeleton } from "../messages/overlap.ts";

/** The share of the longer message's words that must stand in the other one, in order. */
const SHARED = 0.6;

/** The words of a text, with a blank for each value. A payment ID that starts with a name goes with it. */
function wordsOf(text: string, names: string[] = []): string[] {
  const places: Span[] = [];
  const lower = text.toLowerCase();
  for (const name of names.map((item) => item.toLowerCase()).filter((item) => item !== "")) {
    for (let start = lower.indexOf(name); start >= 0; start = lower.indexOf(name, start + 1)) {
      const end = start + name.length;
      const rest = /^@[a-z0-9.-]*[a-z0-9]/.exec(lower.slice(end))?.[0].length ?? 0;
      places.push({ start, end: end + rest });
    }
  }
  return skeleton(text, places).split(" ");
}

/** The length of the longest run of words, with gaps, that both have in the same order. */
function inOrder(a: string[], b: string[]): number {
  const row = new Array<number>(b.length + 1).fill(0);
  for (const word of a) {
    let diagonal = 0;
    b.forEach((other, j) => {
      const above = row[j + 1] ?? 0;
      row[j + 1] = word === other ? diagonal + 1 : Math.max(above, row[j] ?? 0);
      diagonal = above;
    });
  }
  return row[b.length] ?? 0;
}

function alike(a: string[], b: string[], share: number): boolean {
  // The small subtraction stops 6 of 10 words from failing for a rounding error.
  const needed = share * Math.max(a.length, b.length) - 1e-9;
  return Math.min(a.length, b.length) >= needed && inOrder(a, b) >= needed;
}

export const sameWording = (a: string, b: string): boolean => alike(wordsOf(a), wordsOf(b), SHARED);

/** Groups that can be joined. A group is named by its lowest member. */
function groups(size: number) {
  const parent = Array.from({ length: size }, (_, i) => i);
  const find = (i: number): number => {
    let at = i;
    while (parent[at] !== at) at = parent[at] ?? at;
    parent[i] = at;
    return at;
  };
  const join = (i: number, j: number) => {
    const [a, b] = [find(i), find(j)];
    parent[Math.max(a, b)] = Math.min(a, b);
  };
  return { find, join };
}

export interface Worded {
  text: string;
  /** The names that the publisher's label gives, which are values and not wording. */
  names: string[];
}

function joinByWording(rows: Worded[], share: number) {
  const words = rows.map(({ text, names }) => wordsOf(text, names));
  const { find, join } = groups(rows.length);
  words.forEach((mine, i) => {
    for (let j = 0; j < i; j += 1) {
      if (find(i) !== find(j) && alike(mine, words[j] ?? [], share)) join(i, j);
    }
  });
  return { find, join };
}

/** The group of each text by the first rule alone: the place of its earliest member. */
export function groupByWording(rows: Worded[]): number[] {
  const { find } = joinByWording(rows, SHARED);
  return rows.map((_, i) => find(i));
}

export interface ToGroup extends Worded {
  payment: boolean;
  /** Messages with the same one say the same, in other words or another language. */
  sameMeaning: string | null;
}

/** A root for each row, and how many groups held both payments and other messages, and so became two. */
export function rootsOf(
  set: string,
  rows: ToGroup[],
  share = SHARED,
): { roots: string[]; crossing: number } {
  const { find, join } = joinByWording(rows, share);
  const seen = new Map<string, number>();
  rows.forEach(({ sameMeaning }, i) => {
    if (sameMeaning === null) return;
    const other = seen.get(sameMeaning);
    if (other === undefined) seen.set(sameMeaning, i);
    else join(other, i);
  });
  const numbers = new Map<string, number>();
  const roots = rows.map(({ payment }, i) => {
    const key = `${find(i)} ${payment}`;
    const number = numbers.get(key) ?? numbers.size + 1;
    numbers.set(key, number);
    return `${set}-${number}`;
  });
  return { roots, crossing: numbers.size - new Set(rows.map((_, i) => find(i))).size };
}

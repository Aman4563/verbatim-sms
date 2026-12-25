/** Finds wording that two sets of messages share, and wording that a message shares with other text. */
import { plainDigits } from "../core/digits.ts";
import type { Message, Span } from "../core/types.ts";
import { BANKS, EMPLOYERS, PEOPLE, PLACES, SHOPS } from "./values.ts";

/**
 * Runs of words that any bank may use, so sharing them means nothing. Each addition needs a review, and
 * the list may hold at most 20.
 */
export const STOCK_PHRASES: readonly string[] = [];

export interface Overlap {
  /** The message, and what it shares wording with: another message, or the number of a source text. */
  a: string;
  b: string;
  reason: "same root" | "same wording" | "nearly the same" | "shared runs" | "copied run";
  /** How many real words for a copied run. Otherwise the share of words or runs, from 0 to 1. */
  length: number;
}

const MASK = "#";
const RUN = 5;
/** So many real words in a row, shared with a file of a tool, count as copied. */
export const COPIED = 8;
/** How many words of other text one masked value may stand for, such as a long shop name. */
const LONGEST_VALUE = 6;

/**
 * One spelling for what people write in several ways: digits, capitals, apostrophes, and the dot under
 * Hindi letters. Names and texts both go through it, or a name would no longer match.
 */
const simple = (text: string) =>
  plainDigits(text.normalize("NFC"))
    .toLowerCase()
    .replace(/['\u2019\u093c]/g, "");

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NAMES = [
  ...BANKS.flatMap((bank) => [bank.name, bank.short, bank.hi, bank.sender]),
  ...[
    ...Object.values(SHOPS).flatMap(({ shops }) => [...shops]),
    ...PEOPLE,
    ...EMPLOYERS,
    ...PLACES,
  ].flatMap((item: { name: string; hi?: string }) => [item.name, item.hi ?? ""]),
]
  .filter((name) => name !== "")
  .map(simple)
  // Longer names first, so that "Indian Overseas Bank" isn't cut at a shorter one.
  .sort((a, b) => b.length - a.length);
const LETTER = String.raw`[\p{L}\p{M}\p{N}]`;
const KNOWN_NAME = new RegExp(
  `(?<!${LETTER})(?:${NAMES.map(escaped).join("|")})(?!${LETTER})`,
  "giu",
);
const ADDRESS = /https?:\/\/\S+|\S+@\S+/g;
const MONTH =
  /^(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|जनवरी|फरवरी|मार्च|अप्रैल|मई|जून|जुलाई|अगस्त|सितंबर|अक्टूबर|नवंबर|दिसंबर)$/;
const CURRENCY = /^(?:rs|inr|रु|x+)$/;

/** The words of a text, with every value turned into one mask. Currency signs and "XX" are dropped. */
function maskedWords(text: string): string[] {
  const plain = simple(text).replace(ADDRESS, ` ${MASK} `).replace(KNOWN_NAME, ` ${MASK} `);
  const words: string[] = [];
  for (const word of plain.match(/#|[\p{L}\p{M}\p{N}]+/gu) ?? []) {
    if (CURRENCY.test(word)) continue;
    const value = word === MASK || /\p{N}/u.test(word) || MONTH.test(word);
    const afterValue = words.at(-1) === MASK;
    // "7:42 pm" is one value, and so are a date and a time side by side.
    if (afterValue && (value || word === "am" || word === "pm")) continue;
    words.push(value ? MASK : word);
  }
  return words;
}

/** A message's wording without its values: the given places, and any number, date or known name. */
export function skeleton(text: string, slots: Span[]): string {
  let masked = text.replaceAll(MASK, " ");
  for (const { start, end } of [...slots].sort((a, b) => b.start - a.start)) {
    masked = `${masked.slice(0, start)} ${MASK} ${masked.slice(end)}`;
  }
  return maskedWords(masked).join(" ");
}

function skeletonOf({ text, gold }: Message): string {
  const { amountPaise = [], accountTail = [], counterparty = [] } = gold.spans;
  return skeleton(text, [...amountPaise, ...accountTail, ...counterparty]);
}

const stockWords = STOCK_PHRASES.map((phrase) => ` ${skeleton(phrase, [])} `);

/** Every five words in a row. A shorter text is one run. */
function runsOf(words: string[]): string[] {
  const count = Math.max(1, words.length - RUN + 1);
  return Array.from({ length: count }, (_, i) => words.slice(i, i + RUN).join(" ")).filter(
    (run) => !stockWords.some((phrase) => phrase.includes(` ${run} `)),
  );
}

/** How many words must be added, dropped or changed to turn one text into the other. */
function wordChanges(a: string[], b: string[]): number {
  let row = b.map((_, j) => j + 1);
  a.forEach((word, i) => {
    let [diagonal, left] = [i, i + 1];
    row = row.map((above, j) => {
      const best = Math.min(above + 1, left + 1, diagonal + (word === b[j] ? 0 : 1));
      [diagonal, left] = [above, best];
      return best;
    });
  });
  return row.at(-1) ?? a.length;
}

/**
 * Messages in `a` whose wording also stands in `b`: the same skeleton, at least 80% of its five-word
 * runs, or at least 85% of its words in the same order. The last rule is needed because one changed word
 * in the middle of 20 breaks 5 of the 16 runs. A shared root counts too if the splits differ: it marks a
 * translation, which no comparison of words can see. There is at most one finding per skeleton.
 */
export function overlaps(a: Message[], b: Message[]): Overlap[] {
  const others = new Map<string, string>();
  const roots = new Map(b.map((message) => [`${message.split}/${message.root}`, message]));
  for (const message of b) {
    const wording = skeletonOf(message);
    if (!others.has(wording)) others.set(wording, message.id);
  }
  const runs = new Map<string, string>();
  for (const [wording, id] of others) {
    for (const run of runsOf(wording.split(" "))) if (!runs.has(run)) runs.set(run, id);
  }

  const found: Overlap[] = [];
  const seen = new Set<string>();
  for (const message of a) {
    const wording = skeletonOf(message);
    if (seen.has(wording)) continue;
    seen.add(wording);
    const related = [...roots.values()].find(
      ({ root, split }) => root === message.root && split !== message.split,
    );
    if (related !== undefined) {
      found.push({ a: message.id, b: related.id, reason: "same root", length: 1 });
      continue;
    }
    const same = others.get(wording);
    if (same !== undefined) {
      found.push({ a: message.id, b: same, reason: "same wording", length: 1 });
      continue;
    }
    const words = wording.split(" ");
    let close: Overlap | undefined;
    for (const [other, id] of others) {
      const theirs = other.split(" ");
      const length = 1 - wordChanges(words, theirs) / Math.max(words.length, theirs.length);
      if (length >= 0.85 && length > (close?.length ?? 0)) {
        close = { a: message.id, b: id, reason: "nearly the same", length };
      }
    }
    if (close !== undefined) {
      found.push(close);
      continue;
    }
    const mine = runsOf(words);
    const shared = mine.filter((run) => runs.has(run));
    const share = mine.length === 0 ? 0 : shared.length / mine.length;
    if (share >= 0.8) {
      const b = runs.get(shared[0] ?? "") ?? "";
      found.push({ a: message.id, b, reason: "shared runs", length: share });
    }
  }
  return found;
}

/** What stands between two quotes: only spaces, plus signs and comments. */
const BETWEEN = /["'`]((?:[\s+]|\/\/[^\n]*\n|#[^\n]*\n|\/\*(?:[^*]|\*(?!\/))*\*\/)+)["'`]/g;

/**
 * A source as it is, and again without the comments between two strings that it joins. Both, because a
 * string may itself start with "//" or "#".
 */
function versions(source: string): string[] {
  const joined = source.replace(BETWEEN, (all, inside) => (/[^\s+]/.test(inside) ? " " : all));
  return joined === source ? [source] : [source, joined];
}

/** Source code as the text that it writes: escapes and HTML codes become the characters they stand for. */
const unescaped = (source: string) =>
  source
    .replace(/&(?:amp;)*(?:#39|#x27|apos|lsquo|rsquo|#8217);/gi, "'")
    .replace(/\\u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
    .replace(/\\(['"])/g, "$1")
    // Line breaks that code writes as \n.
    .replace(/\\[nrt]/g, " ");

/**
 * Messages that share 8 or more real words in a row with other text, such as a tool's test files. Values
 * may stand between the words, but don't count. One may stand for up to six words of the other text, so
 * a name that we don't know can't hide a copy.
 * `b` is the place of the text in `sources`. There is one finding per skeleton and source: the longest run.
 */
export function copiedRuns(messages: Message[], sources: string[]): Overlap[] {
  const wordings = new Map<string, string>();
  for (const message of messages) {
    const wording = skeletonOf(message);
    if (!wordings.has(wording)) wordings.set(wording, message.id);
  }
  /** The longest run per wording, if it is long enough. */
  const runsIn = (source: string): Map<string, number> => {
    const theirs = maskedWords(unescaped(source).replaceAll(MASK, " "));
    const places = new Map<string, number[]>();
    theirs.forEach((word, at) => {
      const list = places.get(word);
      if (list) list.push(at);
      else places.set(word, [at]);
    });
    const found = new Map<string, number>();
    for (const wording of wordings.keys()) {
      const mine = wording.split(" ");
      /** The longest run from here, or 0 if these two words don't match. */
      const runFrom = (i: number, j: number): number => {
        if (i >= mine.length || j >= theirs.length) return 0;
        if (mine[i] === theirs[j]) {
          let longest = (mine[i] === MASK ? 0 : 1) + runFrom(i + 1, j + 1);
          if (mine[i] === MASK) longest = Math.max(longest, throughValue(i, j));
          return longest;
        }
        return mine[i] === MASK ? throughValue(i, j) : 0;
      };
      const throughValue = (i: number, j: number): number => {
        let after = 0;
        for (let skip = 1; skip <= LONGEST_VALUE; skip += 1) {
          // Two unknown values in a row would match anything.
          if (mine[i + 1] === theirs[j + skip]) after = Math.max(after, runFrom(i + 1, j + skip));
        }
        return after;
      };
      let longest = 0;
      mine.forEach((word, i) => {
        for (const j of places.get(word) ?? []) longest = Math.max(longest, runFrom(i, j));
      });
      if (longest >= COPIED) found.set(wording, longest);
    }
    return found;
  };
  return sources.flatMap((source, number) => {
    const runs = versions(source).map(runsIn);
    return [...wordings].flatMap(([wording, id]): Overlap[] => {
      const length = Math.max(0, ...runs.map((run) => run.get(wording) ?? 0));
      return length === 0 ? [] : [{ a: id, b: String(number), reason: "copied run", length }];
    });
  });
}

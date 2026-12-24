/**
 * Whether our smaller copy of altslate small reads as well as its original. The limits, and how each figure is counted,
 * were written down here and in docs/method.md before any model ran.
 */
import { isDeepStrictEqual } from "node:util";
import type { BenchOutcome } from "./outcomes.ts";
import { countAll } from "./report.ts";
import type { Indexed } from "./sets.ts";

/** Sizes in bytes, with 1 MB as 1,000,000. A page loads the model, the tokenizer and the runtime. */
export const LIMITS = { modelBytes: 60_000_000, pageBytes: 65_000_000, pointsLost: 1 };

/**
 * What a page downloads to run a model, from the npm package onnxruntime-web: dist/ort.wasm.min.mjs,
 * dist/ort-wasm-simd-threaded.mjs and dist/ort-wasm-simd-threaded.wasm. Web servers send these files compressed.
 */
export const RUNTIME = {
  name: "onnxruntime-web 1.31.1",
  bytes: 14_927_315,
  gzipBytes: 3_818_799,
};

/** The pieces of one text, each with the label that a model gave it. */
export interface Tagged {
  offsets: readonly (readonly [start: number, end: number])[];
  labels: readonly string[];
}

/** The field of each character. The last piece that stands for it decides, because an added space comes before it. */
function fieldsOf({ offsets, labels }: Tagged): Map<number, string> {
  const fields = new Map<number, string>();
  for (const [i, [start, end]] of offsets.entries()) {
    const field = (labels[i] ?? "O").replace(/^[BI]-/, "");
    for (let at = start; at < end; at += 1) fields.set(at, field);
  }
  return fields;
}

/**
 * How many pieces of the original have the same field in the copy. The two cut a text in different places, so the
 * characters of each piece are compared. A character that a model didn't reach has no field.
 */
export function agreement(original: Tagged, copy: Tagged): { same: number; all: number } {
  const [before, after] = [fieldsOf(original), fieldsOf(copy)];
  const pieces = original.offsets.filter(([start, end]) => end > start);
  const same = pieces.filter(([start, end]) => {
    for (let at = start; at < end; at += 1) {
      if ((before.get(at) ?? "O") !== (after.get(at) ?? "O")) return false;
    }
    return true;
  });
  return { same: same.length, all: pieces.length };
}

/** What two readings of the same texts say about the copy, for one set. No text and no value is in it. */
export interface Pieces {
  same: number;
  all: number;
  /** Messages with the same direction, amount, account and name, right or wrong. */
  sameAnswer: number;
  /** IDs of the messages with Tamil letters, which the copy reads byte by byte. */
  tamil: string[];
  /** Texts with as many pieces as a model may read, so that their end may be missing. */
  originalAtLimit: number;
  copyAtLimit: number;
}

export interface Compared {
  messages: number;
  originalRight: number;
  copyRight: number;
  onlyOriginalRight: number;
  onlyCopyRight: number;
}

/** Counts from what the benchmark saved, by the same rules as the report. The models take no sender. */
export function compared(
  index: readonly Indexed[],
  original: BenchOutcome[],
  copy: BenchOutcome[],
): Compared {
  const items = [...index];
  const rights = (outcomes: BenchOutcome[]) =>
    countAll(items, outcomes, { label: "guide", withSender: true }).map(({ item, counted }) => {
      if (counted === null) throw new Error(`${item.id} wasn't read by both models`);
      if (counted.waiting) throw new Error(`${item.id} was late and waits for its one more try`);
      return counted.outcome.right;
    });
  const [before, after] = [rights(original), rights(copy)];
  const count = (test: (original: boolean, copy: boolean) => boolean) =>
    before.filter((right, i) => test(right, after[i] ?? false)).length;
  return {
    messages: items.length,
    originalRight: count((right) => right),
    copyRight: count((_, right) => right),
    onlyOriginalRight: count((one, other) => one && !other),
    onlyCopyRight: count((one, other) => other && !one),
  };
}

const added = (parts: Compared[]): Compared => {
  const sum = (of: (part: Compared) => number) => parts.reduce((all, part) => all + of(part), 0);
  return {
    messages: sum(({ messages }) => messages),
    originalRight: sum(({ originalRight }) => originalRight),
    copyRight: sum(({ copyRight }) => copyRight),
    onlyOriginalRight: sum(({ onlyOriginalRight }) => onlyOriginalRight),
    onlyCopyRight: sum(({ onlyCopyRight }) => onlyCopyRight),
  };
};

/** `counts` is for all messages together. In whole numbers, so that nothing is rounded to a limit. */
export function verdict(
  {
    messages,
    originalRight,
    copyRight,
  }: Pick<Compared, "messages" | "originalRight" | "copyRight">,
  { modelBytes, pageBytes }: { modelBytes: number; pageBytes: number },
): { accepted: boolean; problems: string[] } {
  if (messages === 0) throw new Error("no messages were compared");
  const problems = [
    ...(modelBytes > LIMITS.modelBytes ? ["the model is over 60 MB"] : []),
    ...(pageBytes > LIMITS.pageBytes ? ["a page would load over 65 MB"] : []),
    ...((originalRight - copyRight) * 100 > LIMITS.pointsLost * messages
      ? ["it loses more than 1 point"]
      : []),
  ];
  return { accepted: problems.length === 0, problems };
}

export interface BothRead {
  index: Indexed[];
  original: BenchOutcome[];
  copy: BenchOutcome[];
}

/** What is published about a set of messages. */
export interface Counts extends Compared, Omit<Pieces, "same" | "all" | "tamil"> {
  pieces: Pick<Pieces, "same" | "all">;
}
type Apart = Record<"withTamilLetters" | "others", Compared>;
interface Sizes {
  modelBytes: number;
  tokenizerGzipBytes: number;
  runtimeGzipBytes: number;
}

/** The totals and the verdict, which follow from the sets. All sets count together. */
function concluded(sets: Record<string, Counts>, apart: Apart, sizes: Sizes) {
  const parts = Object.values(sets);
  const sum = (of: (part: Counts) => number) => parts.reduce((all, part) => all + of(part), 0);
  const all: Counts = {
    ...added(parts),
    sameAnswer: sum(({ sameAnswer }) => sameAnswer),
    pieces: { same: sum(({ pieces }) => pieces.same), all: sum(({ pieces }) => pieces.all) },
    originalAtLimit: sum(({ originalAtLimit }) => originalAtLimit),
    copyAtLimit: sum(({ copyAtLimit }) => copyAtLimit),
  };
  const { modelBytes, tokenizerGzipBytes, runtimeGzipBytes } = sizes;
  const pageBytes = modelBytes + tokenizerGzipBytes + runtimeGzipBytes;
  const size = { modelBytes, tokenizerGzipBytes, runtimeGzipBytes, pageBytes };
  return {
    labels: "generated together with the messages, not yet checked by a person",
    size,
    limits: LIMITS,
    ...verdict(all, size),
    all,
    apart,
    sets,
  };
}

/** Everything that is published about the copy, and whether it is accepted. */
export function shrunkResult(
  sets: Record<string, BothRead>,
  pieces: Record<string, Pieces>,
  sizes: Sizes,
) {
  const parts = Object.entries(sets).map(([name, { index, original, copy }]) => {
    const own = pieces[name];
    if (own === undefined) throw new Error(`the pieces of ${name} weren't compared`);
    const { same, all, tamil, ...others } = own;
    const only = (isTamil: boolean) => index.filter(({ id }) => tamil.includes(id) === isTamil);
    return {
      name,
      counts: { ...compared(index, original, copy), ...others, pieces: { same, all } },
      withTamilLetters: compared(only(true), original, copy),
      others: compared(only(false), original, copy),
    };
  });
  return concluded(
    Object.fromEntries(parts.map(({ name, counts }) => [name, counts])),
    {
      withTamilLetters: added(parts.map(({ withTamilLetters }) => withTamilLetters)),
      others: added(parts.map(({ others }) => others)),
    },
    sizes,
  );
}

/** Whether a published result follows from its own figures. Without the outcomes nobody can tell more. */
export function addsUp(result: ReturnType<typeof shrunkResult>): boolean {
  const { size, apart, sets, all } = result;
  const { runtimeGzipBytes: _, ...own } = size;
  const again = concluded(sets, apart, { ...own, runtimeGzipBytes: RUNTIME.gzipBytes });
  const parts = Object.values(apart);
  return (
    isDeepStrictEqual({ ...result, ...again }, result) &&
    isDeepStrictEqual(added(parts), added([all])) &&
    [...Object.values(sets), ...parts].every(
      ({ originalRight, copyRight, onlyOriginalRight, onlyCopyRight }) =>
        originalRight - copyRight === onlyOriginalRight - onlyCopyRight,
    )
  );
}

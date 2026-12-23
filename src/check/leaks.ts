/** Finds the sealed test in other files, also if its texts were wrapped, escaped or partly changed. */
import type { Family } from "../messages/build.ts";
import { build } from "../messages/build.ts";
import { plantedIn } from "./plant.ts";
import { labelHash, type Source, screens } from "./queue.ts";
import type { ToCheck } from "./types.ts";

/** This many words in a row are enough to know a text again. */
const RUN = 8;
/** So many of them must be words and not numbers. */
const LETTERS = 5;
const HASH = 12;

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
const letter = (code: number, or: string) => (code <= 0x10ffff ? String.fromCodePoint(code) : or);

function decodeAddress(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** The text as somebody reads it, whatever code, JSON, HTML or an address made of it. */
const readable = (text: string): string =>
  text
    .replace(/(?:%[0-9a-f]{2})+/gi, decodeAddress)
    .replace(/\\+u(?:\{([0-9a-f]{1,6})\}|([0-9a-f]{4}))/gi, (all, long, four) =>
      letter(Number.parseInt(long ?? four, 16), all),
    )
    .replace(/\\+x([0-9a-f]{2})/gi, (all, code) => letter(Number.parseInt(code, 16), all))
    .replace(/&#x([0-9a-f]{1,6});/gi, (all, code) => letter(Number.parseInt(code, 16), all))
    .replace(/&#(\d{1,7});/g, (all, code) => letter(Number(code), all))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (all, name) => NAMED[name] ?? all)
    .replace(/\\+[nrt]/g, " ")
    .normalize("NFKC")
    .replace(/[\p{Cf}]/gu, "")
    .toLowerCase();

/** Only the words. All numbers are alike, so that a text with other amounts is still known. */
const wordsOf = (text: string): string[] =>
  (text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .map((word) => word.replace(/\p{N}+/gu, "#"))
    .filter((word, i, all) => word !== "#" || all[i - 1] !== "#");

function runsOf(words: string[]): string[] {
  const runs: string[] = [];
  for (let i = 0; i + RUN <= words.length; i += 1) {
    const run = words.slice(i, i + RUN);
    if (run.filter((word) => /\p{L}/u.test(word)).length >= LETTERS) runs.push(run.join(" "));
  }
  return runs;
}

interface Traces {
  runs: Set<string>;
  hashes: Set<string>;
  ids: Set<string>;
  /** Texts too short for a run. */
  short: Set<string>;
}

/** All that can be shown of a set: its messages, and the planted ones of both rounds for every family. */
function tracesOf(source: Source): Traces {
  const { families, seed } = source;
  const real: ToCheck[] = build(families, seed);
  const first = screens(source);
  const textsOf = (messages: ToCheck[]) => new Set(messages.map(({ text }) => text));
  const rounds = [textsOf(real), textsOf(first)];
  const planted = families.flatMap((family) =>
    rounds.flatMap((taken, round) => plantedIn(family, seed, round, taken) ?? []),
  );
  const all = [...real, ...first, ...planted];
  const texts = [...all.map(({ text }) => text), ...families.map(({ template }) => template)];
  const words = texts.map((text) => wordsOf(readable(text)));
  return {
    runs: new Set(words.flatMap(runsOf)),
    short: new Set(words.filter((list) => list.length < RUN).map((list) => ` ${list.join(" ")} `)),
    hashes: new Set(all.map((message) => labelHash(message).slice(0, HASH))),
    ids: new Set(families.flatMap(({ id, root }: Family) => [id, root])),
  };
}

export type Found = "a text" | "an ID" | "the hash of a label";

/** Says what of the sealed set a file gives away. What the public set has too is no leak. */
export function leakFinder(sealed: Source, open: Source): (path: string, text: string) => Found[] {
  const [own, known] = [tracesOf(sealed), tracesOf(open)];
  const secret = (name: keyof Traces) =>
    new Set([...own[name]].filter((trace) => !known[name].has(trace)));
  const [runs, short, hashes] = [secret("runs"), secret("short"), secret("hashes")];
  const ids = [...secret("ids")].map((id) => id.toLowerCase().replace(/[^a-z0-9-]/g, "\\$&"));
  const anyId = new RegExp(`(?<![\\w-])(?:${ids.join("|")})(?:-planted)?(?:-\\d+)?(?![\\w-])`);
  const holdsText = (text: string) => {
    const words = wordsOf(text);
    const line = ` ${words.join(" ")} `;
    return runsOf(words).some((run) => runs.has(run)) || [...short].some((s) => line.includes(s));
  };
  return (path, text) => {
    const read = readable(text);
    const found: Found[] = [];
    // With and without what stands in tags, as either can hold a text or cut one in two.
    if (holdsText(read) || holdsText(read.replace(/<\/?[a-z][^<>]*>/g, " "))) found.push("a text");
    if (ids.length > 0 && anyId.test(`${path.toLowerCase()} ${read}`)) found.push("an ID");
    const codes = read.match(/[0-9a-f]{12,}/g) ?? [];
    if (codes.some((code) => hashes.has(code.slice(0, HASH)))) found.push("the hash of a label");
    return found;
  };
}

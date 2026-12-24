/**
 * Do our adapters for the small models cut a text and read labels as the authors' own code does? No model runs here, so
 * this says nothing about how well one reads. The texts are all messages of the benchmark, and others: the examples in
 * the files of three tools, those in tests/fixtures/indicfin-pieces.json, and strings put together at random.
 *
 * - The pieces: the package `tokenizers` with the tokenizer.json of each model.
 * - What labels mean, with labels put on at random: the Python code on the card of altslate small, and the code of the
 *   demo page of IndicFin-Edge v2.
 * - Whether the fixture still has what that package gives.
 * - Why our smaller copy keeps the single characters of only four kinds: the two shares in docs/method.md, from the
 *   examples alone.
 *
 * It prints counts and no text. Needs npm run models, npm run outside-sets, and Python with tools/requirements.txt as
 * `python`.
 *
 * Usage: node scripts/check-pieces.ts [--write]     --write puts the words, pieces and vocabulary into the fixture
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loadOpen, OPEN_SETS } from "../src/bench/sets.ts";
import { randomFrom } from "../src/messages/random.ts";
import { altslateReader, type Parsed } from "../src/tools/altslate.ts";
import { bpeTokenizer } from "../src/tools/bpe.ts";
import { cutWords, indicfinReader, wordsOf } from "../src/tools/indicfin.ts";
import { MODELS } from "../src/tools/models.ts";
import { publishedTexts } from "./examples.ts";
import { type Cut, demoPage, inTwoLines, isSame, LENGTH, reference } from "./reference.ts";
import { writeJson } from "./write-json.ts";

const FIXTURE = join(import.meta.dirname, "..", "tests", "fixtures", "indicfin-pieces.json");
const ALTSLATE = join(MODELS, "altslate");
const INDICFIN = join(MODELS, "indicfin");
/** As on the card of altslate small. */
const MOST_PIECES = 192;
const STRINGS = 3000;
/** How often each text gets labels at random. */
const ROUNDS = 4;
/**
 * The nine characters of altslate's vocabulary that our words and pieces for IndicFin-Edge v2 don't treat as its author
 * does. Six are a space in only one of Python and JavaScript, and three are marks that its tokenizer is too old to know.
 * No message has one, and the strings leave them out.
 */
const ODD = new Set("\u001c\u001d\u001e\u001f\u0085\ufeff\u0d00\u{1e944}\u{1e945}");

const random = randomFrom("check-pieces");
const read = (...path: string[]) => JSON.parse(readFileSync(join(...path), "utf8"));
const isEqual = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);
const inOrder = (answer: object) => Object.entries(answer).sort();
const namesIn = (byNumber: Record<string, string>) =>
  Object.keys(byNumber).map((_, i) => byNumber[i] ?? "");

function say(id: string, right: readonly boolean[], what: string): void {
  const same = right.filter(Boolean).length;
  console.log(`check: ${id}, ${same} of ${right.length} ${what}`);
  if (same < right.length) process.exitCode = 1;
}

/** A string of known pieces, single characters of any script, words of the fixture, and spaces. */
function madeUpString(pieces: string[], characters: string[], words: string[]): string {
  const parts = Array.from({ length: random.whole(1, 40) }, () =>
    random.pick([
      () => random.pick(pieces),
      () => random.pick(pieces),
      () => random.pick(characters),
      () => random.pick(words),
      () => random.pick([" ", "  ", "\n", "\t", ".", ",", "₹", "Rs."]),
    ])(),
  );
  return parts.join("");
}

/** One label for each piece. The same field comes again and again, so that there is something to join. */
function madeUpLabels(count: number, labels: readonly string[]): number[] {
  const fields = [...new Set(labels.filter((name) => name !== "O").map((name) => name.slice(2)))];
  let field = random.pick(fields);
  return Array.from({ length: count }, () => {
    if (random.whole(1, 8) === 1) field = random.pick(fields);
    return labels.indexOf(random.pick(["O", "O", `B-${field}`, `I-${field}`, `I-${field}`]));
  });
}

/** Scores in which each row has the given label as the highest. */
const rowsOf = (given: number[], labels: readonly string[]) =>
  given.map((label) => labels.map((_, i) => Number(i === label)));

const messages = OPEN_SETS.flatMap((name) => loadOpen(name).messages.map(({ text }) => text));
const examples = await publishedTexts();
const fixture: { about: string; texts: { text: string }[] } = read(FIXTURE);
const own = fixture.texts.map(({ text }) => text);
const tokenizer = read(ALTSLATE, "tokenizer.json");
const pieces = Object.keys(tokenizer.model.vocab)
  .map((piece) => piece.replaceAll("▁", " "))
  .filter((piece) => ![...piece].some((char) => ODD.has(char)));
const characters = pieces.filter((piece) => [...piece].length === 1);
const ownWords = own.flatMap((text) => text.split(" "));
const others = [
  ...examples,
  ...own,
  ...Array.from({ length: STRINGS }, () => madeUpString(pieces, characters, ownWords)),
];
const texts = [...messages, ...others];

const files = {
  altslate: join(ALTSLATE, "tokenizer.json"),
  indicfin: join(INDICFIN, "tokenizer.json"),
};
const [altslateCuts, indicfinCuts, fixtureCuts, vocabulary, shares] = reference([
  { do: "pieces", tokenizer: files.altslate, length: MOST_PIECES, texts },
  { do: "words", tokenizer: files.indicfin, length: LENGTH, texts },
  { do: "words", tokenizer: files.indicfin, length: LENGTH, texts: own },
  { do: "excerpt", tokenizer: files.indicfin, texts: own },
  { do: "shares", tokenizer: files.altslate, texts: examples },
]) as [
  [ids: number[], offsets: [number, number][]][],
  Cut[],
  Cut[],
  Record<string, number>,
  { same: number; of: number }[],
];

const wanted = {
  about: fixture.about,
  texts: own.map((text, i) => ({ text, ...inTwoLines(fixtureCuts[i] as Cut) })),
  vocabulary,
};
if (process.argv.includes("--write")) writeJson(FIXTURE, wanted);
say("indicfin", [isEqual(read(FIXTURE), wanted)], "fixtures are up to date");

function sayPieces(id: string, right: boolean[]): void {
  const what = "have the pieces of the author's tokenizer";
  say(id, right.slice(0, messages.length), `messages ${what}`);
  say(id, right.slice(messages.length), `other texts ${what}`);
}

const cut = bpeTokenizer(tokenizer);
sayPieces(
  "altslate",
  texts.map((text, i) => {
    const { ids, offsets } = cut(text, MOST_PIECES);
    return isEqual([ids, offsets], altslateCuts[i]);
  }),
);
const indicfinVocabulary = read(INDICFIN, "tokenizer.json").model.vocab;
sayPieces(
  "indicfin",
  texts.map((text, i) => {
    const words = wordsOf(text);
    const { ids, mask, words: of } = cutWords(words, indicfinVocabulary);
    const real = mask.filter((one) => one === 1).length;
    return isEqual([words, ids.slice(0, real), of.slice(0, real)], indicfinCuts[i]);
  }),
);

const again = Array.from({ length: ROUNDS }, () => [...texts.entries()]).flat();
const labels = namesIn(read(ALTSLATE, "config.json").id2label);
const cases = again.map(([i, text]) => {
  const offsets = altslateCuts[i]?.[1] ?? [];
  return { text, offsets, labels: madeUpLabels(offsets.length, labels) };
});
const [answers] = reference([{ do: "decoding", folder: ALTSLATE, cases }]) as [Parsed[]];
let logits: number[] = [];
const run = async () => ({ logits });
const readAltslate = altslateReader({ tokenizer, labels, maxPieces: MOST_PIECES, run });
const right: boolean[] = [];
for (const [i, { text, labels: given }] of cases.entries()) {
  logits = rowsOf(given, labels).flat();
  right.push(isEqual(inOrder(await readAltslate(text)), inOrder(answers[i] ?? {})));
}
say("altslate", right, "made-up answers are those of the author's own code");

const map = read(INDICFIN, "label_map.json");
const names = { kinds: namesIn(map.id2notif_label), labels: namesIn(map.id2bio_tag) };
const theirs = await demoPage(names);
let scores = { kinds: [] as number[], labels: [] as number[][] };
const readIndicfin = indicfinReader({
  ...names,
  vocabulary: indicfinVocabulary,
  run: async () => ({ notif_logits: scores.kinds, bio_logits: scores.labels.flat() }),
});
right.length = 0;
for (const [i, text] of again) {
  const kind = random.whole(0, names.kinds.length - 1);
  // The filling gets labels too. They mean nothing.
  const rows = rowsOf(madeUpLabels(LENGTH, names.labels), names.labels);
  scores = { kinds: names.kinds.map((_, at) => Number(at === kind)), labels: rows };
  const theirCut = indicfinCuts[i] as Cut;
  const real = { ...scores, labels: rows.slice(0, theirCut[1].length) };
  right.push(isSame(await readIndicfin(text), theirs(theirCut, real)));
}
say("indicfin", right, "made-up answers are those of the author's own code");

const [four, every] = shares.map(({ same, of }) => `${((100 * same) / of).toFixed(1)}%`);
console.log(`cut: ${four} of the pieces stay with characters of four kinds, ${every} with all`);

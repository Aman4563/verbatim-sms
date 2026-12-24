/**
 * Before the small models read any message of the benchmark: do our adapters give what the authors' own code gives, with
 * the real models? The texts are the examples in the tools' own files, and the made-up ones in every script of India in
 * tests/fixtures/indicfin-pieces.json. This prints counts and no text.
 *
 * - altslate small: the Python code on its card, run by tools/card_answers.py.
 * - IndicFin-Edge v2: the pieces that the package `tokenizers` makes with its tokenizer.json, and the code of its
 *   author's demo page for what the scores mean.
 * - Our smaller copy: only that it works at all. How well it reads is for the benchmark to say.
 *
 * Needs npm run models, the copy, and Python with tools/requirements.txt as `python`.
 *
 * Usage: node scripts/check-models.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agreement } from "../src/bench/shrunk.ts";
import { type Altslate, altslateReader } from "../src/tools/altslate.ts";
import { indicfinReader } from "../src/tools/indicfin.ts";
import { MODELS, openAltslate, openIndicFin, openModel } from "../src/tools/models.ts";
import fixture from "../tests/fixtures/indicfin-pieces.json" with { type: "json" };
import { labelReader } from "./compare-pieces.ts";
import { examples } from "./examples.ts";
import { type Cut, demoPage, isSame, LENGTH, reference } from "./reference.ts";

const ROOT = join(import.meta.dirname, "..");

const inOrder = (answer: object) => JSON.stringify(Object.entries(answer).sort());

async function sameAsCard(texts: string[], original: Altslate): Promise<number> {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  const folder = mkdtempSync(join(ROOT, ".cache", "check-models-"));
  try {
    writeFileSync(join(folder, "texts.json"), JSON.stringify(texts));
    execFileSync("python", [
      join(ROOT, "tools", "card_answers.py"),
      join(MODELS, "altslate"),
      join(folder, "texts.json"),
      join(folder, "answers.json"),
    ]);
    const answers: object[] = JSON.parse(readFileSync(join(folder, "answers.json"), "utf8"));
    const read = altslateReader(original);
    let same = 0;
    for (const [i, text] of texts.entries()) {
      same += Number(inOrder(await read(text)) === inOrder(answers[i] ?? {}));
    }
    return same;
  } finally {
    rmSync(folder, { recursive: true });
  }
}

async function sameAsAuthor(texts: string[]): Promise<number> {
  const model = await openIndicFin();
  const read = indicfinReader(model);
  const theirs = await demoPage(model);
  const tokenizer = join(MODELS, "indicfin", "tokenizer.json");
  const [cuts] = reference([{ do: "words", tokenizer, length: LENGTH, texts }]) as [Cut[]];
  const filled = (row: number[]) => [...row, ...Array<number>(LENGTH - row.length).fill(0)];
  const count = model.labels.length;
  let same = 0;
  for (const [i, text] of texts.entries()) {
    const cut = cuts[i] as Cut;
    const [, pieces] = cut;
    const { notif_logits = [], bio_logits = [] } = await model.run({
      input_ids: filled(pieces),
      attention_mask: filled(pieces.map(() => 1)),
      token_type_ids: filled([]),
    });
    const scores = Array.from(bio_logits);
    const answer = theirs(cut, {
      kinds: Array.from(notif_logits),
      labels: pieces.map((_, at) => scores.slice(at * count, (at + 1) * count)),
    });
    same += Number(isSame(await read(text), answer));
  }
  return same;
}

/** Whether most examples get the answer of the original. Made just before, so its hashes may not be pinned yet. */
async function copyWorks(texts: string[], original: Altslate): Promise<boolean> {
  const folder = join(MODELS, "altslate-shrunk");
  const readOriginal = labelReader(original);
  const readCopy = labelReader({
    ...original,
    tokenizer: JSON.parse(readFileSync(join(folder, "tokenizer.json"), "utf8")),
    maxPieces: 512,
    run: await openModel(join(folder, "model_int8.onnx")),
  });
  let [answers, same, all] = [0, 0, 0];
  for (const text of texts) {
    const [before, after] = [await readOriginal(text), await readCopy(text)];
    const pieces = agreement(before.tagged, after.tagged);
    same += pieces.same;
    all += pieces.all;
    answers += Number(before.answer === after.answer);
  }
  return answers * 2 > texts.length && same * 2 > all;
}

const lists = Object.entries(examples)
  .filter(([id]) => !["pennywise", "altslate-shrunk"].includes(id))
  .map(([, list]) => list());
const texts = [
  ...new Set([...(await Promise.all(lists)).flat(), ...fixture.texts].map(({ text }) => text)),
];
const original = await openAltslate("altslate");
const say = (id: string, same: number) => {
  console.log(
    `check: ${id}, ${same} of ${texts.length} answers are those of the author's own code`,
  );
  if (same < texts.length) process.exitCode = 1;
};
say("altslate", await sameAsCard(texts, original));
say("indicfin", await sameAsAuthor(texts));
const works = await copyWorks(texts, original);
console.log(`check: the copy ${works ? "works" : "is broken"}`);
if (!works) process.exitCode = 1;

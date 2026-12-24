/**
 * Before the small models read any message of the benchmark: do our adapters give what the authors' own code gives, with
 * the real models? The texts are the examples in the tools' own files. This prints counts and no text.
 *
 * - altslate small: the Python code on its card, run by tools/card_answers.py.
 * - IndicFin-Edge v2: the code of its author's demo page.
 * - Our smaller copy: only that it works at all. How well it reads is for the benchmark to say.
 *
 * Needs npm run models, the copy, and Python with tools/requirements.txt as `python`.
 *
 * Usage: node scripts/check-models.ts
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { agreement } from "../src/bench/shrunk.ts";
import { cachedFile } from "../src/external/load.ts";
import { type Altslate, altslateReader } from "../src/tools/altslate.ts";
import { indicfinReader } from "../src/tools/indicfin.ts";
import { MODELS, openAltslate, openIndicFin, openModel } from "../src/tools/models.ts";
import { labelReader } from "./compare-pieces.ts";
import { examples } from "./examples.ts";
import { fetchPinned } from "./pinned.ts";

const ROOT = join(import.meta.dirname, "..");
const DEMO = ["The demo page of IndicFin-Edge v2", "app.js"] as const;
/** IndicFin-Edge v2 fills every message up to this many pieces. */
const LENGTH = 128;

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

async function sameAsDemo(texts: string[]): Promise<number> {
  await fetchPinned(...DEMO);
  const page = createContext({ console: { log() {}, warn() {}, error() {} } });
  runInContext(readFileSync(cachedFile(...DEMO).path, "utf8"), page);
  const demo = runInContext("__IndicFinEdge", page);
  const model = await openIndicFin();
  const read = indicfinReader(model);
  const kinds = model.labels.length;
  let same = 0;
  for (const text of texts) {
    const tokens = demo.tokenizeText(text);
    const pieces = demo.encodeWordPiece(
      tokens.length > 0 ? tokens : ["[PAD]"],
      model.vocabulary,
      LENGTH,
    );
    const answer = await model.run({
      input_ids: [...pieces.inputIds],
      attention_mask: [...pieces.attentionMask],
      token_type_ids: Array<number>(LENGTH).fill(0),
    });
    const scores = Array.from(answer.bio_logits ?? []);
    const { label, amount, merchant, account } = demo.postprocessOutputs({
      tokens,
      wordIds: pieces.wordIds,
      taskType: "notification",
      notifLogits: Array.from(answer.notif_logits ?? []),
      voiceLogits: Array.from(answer.voice_logits ?? [0]),
      bioLogits: Array.from({ length: LENGTH }, (_, i) => scores.slice(i * kinds, (i + 1) * kinds)),
      notifLabels: model.kinds,
      voiceLabels: ["none"],
      bioTagsVocab: model.labels,
    });
    const ours = await read(text);
    const direction = { EXPENSE: "debit", INCOME: "credit" }[label as string] ?? "none";
    same += Number(
      JSON.stringify([direction, amount, merchant, account]) ===
        JSON.stringify([ours.direction, ours.amount, ours.merchant, ours.account]),
    );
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
const texts = [...new Set((await Promise.all(lists)).flat().map(({ text }) => text))];
const original = await openAltslate("altslate");
const say = (id: string, same: number) => {
  console.log(
    `check: ${id}, ${same} of ${texts.length} answers are those of the author's own code`,
  );
  if (same < texts.length) process.exitCode = 1;
};
say("altslate", await sameAsCard(texts, original));
say("indicfin", await sameAsDemo(texts));
const works = await copyWorks(texts, original);
console.log(`check: the copy ${works ? "works" : "is broken"}`);
if (!works) process.exitCode = 1;

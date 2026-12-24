/**
 * Compare our smaller copy of altslate small with its original on the public messages and the messages by other
 * people, and write the counts to data/shrunk-model.json. It decides whether the copy is accepted: src/bench/shrunk.ts
 * has the limits. Needs npm run models, npm run outside-sets and the copy itself.
 *
 * Usage: node scripts/compare-shrunk.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import lock from "../data/models.lock.json" with { type: "json" };
import { loadOpen, OPEN_SETS } from "../src/bench/sets.ts";
import {
  agreement,
  compared,
  LIMITS,
  type Row,
  type Tagged,
  verdict,
} from "../src/bench/shrunk.ts";
import { FIELDS, type Reading } from "../src/core/types.ts";
import { type Altslate, altslateFields, parse } from "../src/tools/altslate.ts";
import { bpeTokenizer } from "../src/tools/bpe.ts";
import { MODELS, openAltslate, sha256Of } from "../src/tools/models.ts";
import { highest, readSpans } from "../src/tools/tagger.ts";

/**
 * What a page downloads to run a model, from the npm package onnxruntime-web 1.31.1: dist/ort.wasm.min.mjs,
 * dist/ort-wasm-simd-threaded.mjs and dist/ort-wasm-simd-threaded.wasm. Web servers send these files compressed.
 */
const RUNTIME = { name: "onnxruntime-web 1.31.1", bytes: 14_927_315, gzipBytes: 3_818_799 };

/** One run of the model for each text, for its labels and for its answer. */
function reader({ tokenizer, labels, maxPieces, run }: Altslate) {
  const cut = bpeTokenizer(tokenizer);
  return async (text: string): Promise<{ tagged: Tagged; reading: Reading; pieces: number }> => {
    const { ids, offsets } = cut(text, maxPieces);
    const { logits = [] } = await run({ input_ids: ids, attention_mask: ids.map(() => 1) });
    const given = ids.map(
      (_, i) => labels[highest(logits, i * labels.length, labels.length)] ?? "",
    );
    const answer = altslateFields(parse(text, readSpans(logits, offsets, labels)));
    return {
      tagged: { offsets, labels: given },
      reading: { ...answer, offered: [...FIELDS] },
      pieces: ids.length,
    };
  };
}

const original = await openAltslate("altslate");
const copy = await openAltslate("altslate-shrunk");
const [readOriginal, readCopy] = [reader(original), reader(copy)];

const all: Row[] = [];
/** The copy has no pieces for Tamil letters and reads them byte by byte, so these messages are also counted apart. */
const hasTamil = ({ message }: Row) => /\p{Script=Tamil}/u.test(message.text);
const sets: Record<string, unknown> = {};
const pieces = { same: 0, all: 0 };
/** Texts with as many pieces as a model may read, so that their end may be missing. */
const atLimit = { original: 0, copy: 0 };
for (const name of OPEN_SETS) {
  const rows: Row[] = [];
  const own = { same: 0, all: 0 };
  for (const message of loadOpen(name).messages) {
    const [before, after] = [await readOriginal(message.text), await readCopy(message.text)];
    const { same, all: count } = agreement(before.tagged, after.tagged);
    own.same += same;
    own.all += count;
    atLimit.original += Number(before.pieces === original.maxPieces);
    atLimit.copy += Number(after.pieces === copy.maxPieces);
    rows.push({ message, original: before.reading, copy: after.reading });
  }
  sets[name] = { ...compared(rows), pieces: own };
  pieces.same += own.same;
  pieces.all += own.all;
  all.push(...rows);
  console.log(`${name}: ${rows.length} messages compared`);
}

const folder = join(MODELS, "altslate-shrunk");
const size = JSON.parse(readFileSync(join(folder, "size.json"), "utf8"));
const tokenizerGzipBytes = gzipSync(readFileSync(join(folder, "tokenizer.json")), {
  level: 9,
}).length;
const { modelBytes } = size.shrunk;
const pageBytes = modelBytes + tokenizerGzipBytes + RUNTIME.gzipBytes;
const together = compared(all);
const result = {
  labels: "generated together with the messages, not yet checked by a person",
  model: {
    sha256: await sha256Of(join(folder, "model_int8.onnx")),
    madeFrom: lock.models.find(({ id }) => id === "altslate")?.revision,
  },
  size: { ...size, runtime: RUNTIME, tokenizerGzipBytes, pageBytes },
  limits: LIMITS,
  ...verdict(together, { modelBytes, pageBytes }),
  all: { ...together, pieces },
  apart: {
    withTamilLetters: compared(all.filter(hasTamil)),
    others: compared(all.filter((row) => !hasTamil(row))),
  },
  sets,
  atLimit,
};
const path = join(import.meta.dirname, "..", "data", "shrunk-model.json");
writeFileSync(path, `${JSON.stringify(result, null, 2)}\n`);
console.log(`data/shrunk-model.json written: ${result.accepted ? "accepted" : "not accepted"}`);

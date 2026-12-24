/**
 * Read every message with altslate small and with our smaller copy of it, and count how many pieces get the same field
 * and how many answers are the same. src/bench/shrunk.ts says how. The file holds counts and IDs, and no text.
 * Needs npm run models, npm run outside-sets and the copy.
 *
 * Usage: node scripts/compare-pieces.ts --out FILE
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { gzipSync } from "node:zlib";
import { loadOpen, OPEN_SETS } from "../src/bench/sets.ts";
import { agreement, type Pieces, type Tagged } from "../src/bench/shrunk.ts";
import { type Altslate, altslateFields, parse } from "../src/tools/altslate.ts";
import { bpeTokenizer } from "../src/tools/bpe.ts";
import { MODELS, openAltslate } from "../src/tools/models.ts";
import { highest, readSpans } from "../src/tools/tagger.ts";

/** One run of the model for each text, for its labels and for its answer. */
export function labelReader({ tokenizer, labels, maxPieces, run }: Altslate) {
  const cut = bpeTokenizer(tokenizer);
  return async (text: string): Promise<{ tagged: Tagged; answer: string; atLimit: boolean }> => {
    const { ids, offsets } = cut(text, maxPieces);
    const { logits = [] } = await run({ input_ids: ids, attention_mask: ids.map(() => 1) });
    const { direction, amountPaise, accountTail, counterparty } = altslateFields(
      parse(text, readSpans(logits, offsets, labels)),
    );
    return {
      tagged: {
        offsets,
        labels: ids.map((_, i) => labels[highest(logits, i * labels.length, labels.length)] ?? ""),
      },
      answer: JSON.stringify([direction, amountPaise, accountTail, counterparty]),
      atLimit: ids.length === maxPieces,
    };
  };
}

/** The counts for some texts. The IDs are needed only for those with Tamil letters. */
export async function comparePieces(
  messages: readonly { id: string; text: string }[],
  readOriginal: ReturnType<typeof labelReader>,
  readCopy: ReturnType<typeof labelReader>,
): Promise<Pieces> {
  const counts: Pieces = {
    same: 0,
    all: 0,
    sameAnswer: 0,
    tamil: [],
    originalAtLimit: 0,
    copyAtLimit: 0,
  };
  for (const { id, text } of messages) {
    const [original, copy] = [await readOriginal(text), await readCopy(text)];
    const { same, all } = agreement(original.tagged, copy.tagged);
    counts.same += same;
    counts.all += all;
    counts.sameAnswer += Number(original.answer === copy.answer);
    if (/\p{Script=Tamil}/u.test(text)) counts.tamil.push(id);
    counts.originalAtLimit += Number(original.atLimit);
    counts.copyAtLimit += Number(copy.atLimit);
  }
  return counts;
}

if (import.meta.main) {
  const { out } = parseArgs({ options: { out: { type: "string" } } }).values;
  if (out === undefined) throw new Error("--out says where the counts go");
  const readOriginal = labelReader(await openAltslate("altslate"));
  const readCopy = labelReader(await openAltslate("altslate-shrunk"));
  const sets: Record<string, Pieces> = {};
  for (const name of OPEN_SETS) {
    const { messages } = loadOpen(name);
    sets[name] = await comparePieces(messages, readOriginal, readCopy);
    console.log(`pieces: ${name}, ${messages.length} messages compared`);
  }
  const copy = join(MODELS, "altslate-shrunk");
  const sizes = {
    modelBytes: statSync(join(copy, "model_int8.onnx")).size,
    // As a web server sends it.
    tokenizerGzipBytes: gzipSync(readFileSync(join(copy, "tokenizer.json")), { level: 9 }).length,
  };
  writeFileSync(out, `${JSON.stringify({ sizes, sets }, null, 2)}\n`);
}

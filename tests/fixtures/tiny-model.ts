/**
 * A tool with a model of a few bytes, which tests the way from a file to an answer without a download. The model's
 * score for each piece is the piece's own number, or 0 where the mask is 0.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Tool } from "../../src/core/tool.ts";
import { FIELDS } from "../../src/core/types.ts";
import { openModel } from "../../src/tools/models.ts";
import type { Run } from "../../src/tools/tagger.ts";

const MODEL =
  "CAgSADqBAgomCglpbnB1dF9pZHMKDmF0dGVudGlvbl9tYXNrEgRzZWVuIgNNdWwKIAoEc2VlbhIHbnVtYmVycyIE" +
  "Q2FzdCoJCgJ0bxgBoAECCiIKB251bWJlcnMKBGxhc3QSBmxvZ2l0cyIJVW5zcXVlZXplEgR0aW55Kg0IARAHOgEC" +
  "QgRsYXN0WiYKCWlucHV0X2lkcxIZChcIBxITCgcSBWJhdGNoCggSBmxlbmd0aForCg5hdHRlbnRpb25fbWFzaxIZ" +
  "ChcIBxITCgcSBWJhdGNoCggSBmxlbmd0aGInCgZsb2dpdHMSHQobCAESFwoHEgViYXRjaAoIEgZsZW5ndGgKAggB" +
  "QgQKABAR";

export const writeTiny = (path: string) => writeFileSync(path, Buffer.from(MODEL, "base64"));

/** Opens it from a file, like the real ones, and leaves no file behind. */
export async function openTiny(): Promise<Run> {
  const folder = join(import.meta.dirname, "..", "..", ".cache");
  mkdirSync(folder, { recursive: true });
  const own = mkdtempSync(join(folder, "tiny-"));
  try {
    writeTiny(join(own, "model.onnx"));
    return await openModel(join(own, "model.onnx"));
  } finally {
    rmSync(own, { recursive: true });
  }
}

let run: Run | undefined;

export const tools: Tool[] = [
  {
    id: "tiny",
    label: "tiny",
    version: "1",
    licence: "none",
    hostable: false,
    phoneSized: true,
    offered: [...FIELDS],
    claimsHindi: false,
    async load() {
      run = await openTiny();
    },
    async read({ text }) {
      const ids = [...text].map((char) => char.codePointAt(0) ?? 0);
      const { logits = [] } =
        (await run?.({ input_ids: ids, attention_mask: ids.map(() => 1) })) ?? {};
      const amountPaise = Array.from(logits).reduce((sum, score) => sum + score, 0);
      return {
        direction: "debit",
        amountPaise,
        accountTail: null,
        counterparty: null,
        offered: [...FIELDS],
      };
    },
  },
];

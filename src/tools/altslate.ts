/**
 * altslate small, and our changed copy of it. The decoding is the one on its card:
 * https://huggingface.co/altslate/indian-sms-transaction-parser-small (Apache-2.0).
 * This file must also work in a browser.
 */
import { rupeesToPaise } from "../core/normalise.ts";
import type { Direction, Reading } from "../core/types.ts";
import { bpeTokenizer, type TokenizerFile } from "./bpe.ts";
import { type FieldSpan, type Run, readSpans } from "./tagger.ts";

type Name = "amount" | "account" | "counterparty" | "bank" | "date" | "balance" | "ref";
/** The answer in the words of its card, with each value as the message writes it. */
export type Parsed = { type: Direction } & { [name in Name]?: string };

/** The first value of each field counts, and the first amount says which way the money went. */
export function parse(text: string, spans: readonly FieldSpan[]): Parsed {
  const chars = [...text];
  const answer: Parsed = { type: "none" };
  for (const { field, start, end } of spans) {
    const value = chars
      .slice(start, end)
      .join("")
      .replace(/^[ ,;:-]+|[ ,;:-]+$/g, "");
    const direction = /^amount_(debit|credit|none)$/.exec(field)?.[1] as Direction | undefined;
    if (direction === undefined) answer[field as Name] ??= value;
    else if (answer.amount === undefined) Object.assign(answer, { type: direction, amount: value });
  }
  return answer;
}

export interface Altslate {
  tokenizer: TokenizerFile;
  /** By their number, from its config.json. */
  labels: readonly string[];
  /** The rest of a longer text isn't read. */
  maxPieces: number;
  run: Run;
}

export function altslateReader({ tokenizer, labels, maxPieces, run }: Altslate) {
  const cut = bpeTokenizer(tokenizer);
  return async (text: string): Promise<Parsed> => {
    const { ids, offsets } = cut(text, maxPieces);
    const { logits = [] } = await run({ input_ids: ids, attention_mask: ids.map(() => 1) });
    return parse(text, readSpans(logits, offsets, labels));
  };
}

/**
 * Its card: amounts come back as written, "convert them yourself". Three ordinary ways of writing one need a step more:
 * "Rs 500/-", of which the card's own rule for the ends of a value leaves "Rs 500/", the Tamil "ரூ. 500" and "Rs . 500".
 */
const plainAmount = (amount: string) =>
  amount
    .replace(/(?<=\p{Nd})\s*\/$/u, "")
    .replace(/ரூ(?:பாய்)?\.?/, "Rs")
    .replace(/^([\p{L}\p{M}]+)\s+\./u, "$1");

export const altslateFields = (answer: Parsed): Omit<Reading, "offered"> => ({
  direction: answer.type,
  amountPaise: rupeesToPaise(answer.amount && plainAmount(answer.amount)),
  accountTail: answer.account ?? null,
  counterparty: answer.counterparty ?? null,
});

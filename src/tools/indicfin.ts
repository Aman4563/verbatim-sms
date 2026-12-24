/**
 * IndicFin-Edge v2. Its card says nothing about decoding, so this repeats the code of its author's demo page (MIT):
 * https://huggingface.co/spaces/anish595/indic-fin-edge-v2-demo/blob/790205f3219c160ad2ff95842bcd611438b1374e/app.js
 *
 * Only the words and pieces aren't those of that page, which cuts other scripts than Latin in another way than the
 * model has learned. They are those of its tokenizer.json and of the author's Python code, which trained it.
 *
 * This file must also work in a browser.
 */
import { plainDigits } from "../core/digits.ts";
import { rupeesToPaise } from "../core/normalise.ts";
import type { Direction, Reading } from "../core/types.ts";
import { highest, type Joins, type Run, readSpans } from "./tagger.ts";

const LENGTH = 128;
/** In characters. The tokenizer knows no longer word. */
const LONGEST_WORD = 100;
/** A payment ID, a number in the digits of any script, a word in Hindi letters, one in Latin letters, or any other sign. */
const WORD =
  /[A-Za-z0-9._-]+@[A-Za-z0-9.-]+|\p{Nd}+(?:,\p{Nd}+)*(?:\.\p{Nd}+)?|[\u0900-\u0963\u0966-\u097F]+|[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*|\S/gu;
const AMOUNT = /(?:rs\.?|inr|₹)?\s*(\d+(?:,\d+)*(?:\.\d+)?)/i;
const PUNCTUATION = /[!-/:-@[-`{-~\p{P}]/u;
/** Marks above and below a letter, and what can't be seen. The tokenizer keeps unassigned characters, so not all of \p{C}. */
const LEFT_OUT = /[\p{Mn}\p{Cc}\p{Cf}\p{Co}\ufffd]/gu;

/** What each of its four kinds of message means for the money. Only the first two are completed payments. */
const DIRECTIONS: Record<string, Direction> = {
  EXPENSE: "debit",
  INCOME: "credit",
  BILL_OR_ORDER_ALERT: "none",
  SPAM_PROMO_OTP: "none",
};

export interface Answer {
  direction: Direction;
  /** In rupees. */
  amount: number | null;
  merchant: string | null;
  account: string | null;
}

export const wordsOf = (text: string): string[] => text.match(WORD) ?? [];

/** Lower case, no accents, and every punctuation mark on its own. */
const simplified = (word: string): string[] =>
  [...word.normalize("NFD").replace(LEFT_OUT, "")]
    // One character at a time, because a whole word would get another sigma at its end.
    .map((char) => (PUNCTUATION.test(char) ? ` ${char} ` : char.toLowerCase()))
    .join("")
    .split(/\s+/)
    .filter((part) => part !== "");

/** The longest known pieces from the left, or the piece for "unknown" if there is a gap. */
function piecesOf(part: string, idOf: (piece: string) => number | undefined): number[] {
  const unknown = [idOf("[UNK]") ?? 100];
  if ([...part].length > LONGEST_WORD) return unknown;
  const ids: number[] = [];
  for (let start = 0; start < part.length; ) {
    let end = part.length;
    const id = () => idOf((start > 0 ? "##" : "") + part.slice(start, end));
    while (end > start && id() === undefined) end -= 1;
    if (end === start) return unknown;
    ids.push(id() ?? 0);
    start = end;
  }
  return ids;
}

/** The pieces of all words, filled up to 128, and for each piece the number of its word. */
export function cutWords(words: readonly string[], vocabulary: Record<string, number>) {
  const idOf = (piece: string) =>
    Object.hasOwn(vocabulary, piece) ? vocabulary[piece] : undefined;
  const filling = idOf("[PAD]") ?? 0;
  const pieces = words
    .flatMap((word, i) =>
      simplified(word)
        .flatMap((part) => piecesOf(part, idOf))
        .map((id) => ({ id, word: i as number | null })),
    )
    .slice(0, LENGTH - 2);
  // The author's code gives a text without a word one piece of filling as its word.
  if (words.length === 0) pieces.push({ id: filling, word: 0 });
  const all = [
    { id: idOf("[CLS]") ?? 101, word: null },
    ...pieces,
    { id: idOf("[SEP]") ?? 102, word: null },
  ];
  const fill = Array.from({ length: LENGTH - all.length }, () => ({ id: filling, word: null }));
  return {
    ids: [...all, ...fill].map(({ id }) => id),
    mask: [...all.map(() => 1), ...fill.map(() => 0)],
    words: [...all, ...fill].map(({ word }) => word),
  };
}

/** Here positions count words. A word goes on with the span that ends right before it, unless it starts one. */
const nextWord: Joins = (last, word, inside) => inside && word.start === last.end;

/** `pieceWords` has the word of each row of `logits`. The first piece of a word speaks for all of it. */
export function answerOf(
  words: readonly string[],
  kind: string,
  pieceWords: readonly (number | null)[],
  logits: ArrayLike<number>,
  labels: readonly string[],
): Answer {
  const direction = DIRECTIONS[kind];
  if (direction === undefined) throw new Error(`the model has an unknown kind of message: ${kind}`);
  const nothing: Answer = { direction, amount: null, merchant: null, account: null };
  // As on its page: what it takes for spam, an offer or a password never gives a value.
  if (kind === "SPAM_PROMO_OTP" || words.length === 0) return nothing;
  const seen = new Set<number>();
  const offsets = pieceWords.map((word): [number, number] => {
    if (word === null || seen.has(word)) return [0, 0];
    seen.add(word);
    return [word, word + 1];
  });
  const spans = readSpans(logits, offsets, labels, nextWord);
  const first = (field: string) => {
    const span = spans.find((item) => item.field === field);
    return span === undefined ? null : words.slice(span.start, span.end).join(" ");
  };
  const digits = AMOUNT.exec(plainDigits(first("AMT") ?? ""))?.[1];
  return {
    ...nothing,
    amount: digits === undefined ? null : Number(digits.replaceAll(",", "")),
    merchant: first("MERCH"),
    account: first("ACC"),
  };
}

export interface IndicFin {
  vocabulary: Record<string, number>;
  /** Its kinds of message and its labels by their number, from its label_map.json. */
  kinds: readonly string[];
  labels: readonly string[];
  run: Run;
}

export function indicfinReader({ vocabulary, kinds, labels, run }: IndicFin) {
  return async (text: string): Promise<Answer> => {
    const words = wordsOf(text);
    const cut = cutWords(words, vocabulary);
    const { notif_logits = [], bio_logits = [] } = await run({
      input_ids: cut.ids,
      attention_mask: cut.mask,
      token_type_ids: cut.ids.map(() => 0),
    });
    const kind = kinds[highest(notif_logits, 0, kinds.length)] ?? "";
    return answerOf(words, kind, cut.words, bio_logits, labels);
  };
}

export const indicfinFields = (answer: Answer): Omit<Reading, "offered"> => ({
  direction: answer.direction,
  amountPaise: rupeesToPaise(answer.amount),
  accountTail: answer.account,
  counterparty: answer.merchant,
});

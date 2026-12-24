/**
 * Cuts a text into the pieces that altslate small knows, by the rules in its tokenizer.json. The Python package
 * `tokenizers` does the same with that file. A file in another form is refused. This file must also work in a browser.
 */

export interface TokenizerFile {
  normalizer: unknown;
  pre_tokenizer: unknown;
  post_processor: { type: string; single: unknown[] };
  added_tokens: {
    id: number;
    content: string;
    normalized: boolean;
    lstrip: boolean;
    rstrip: boolean;
    single_word: boolean;
  }[];
  model: {
    type: string;
    byte_fallback: boolean;
    dropout: number | null;
    vocab: Record<string, number>;
    /** Two pieces each, with a space between them. The earlier, the sooner they are joined. */
    merges: string[];
  };
}

export interface Pieces {
  ids: number[];
  /** Where each piece stands, in characters of `[...text]`. The marks at both ends stand nowhere: 0 to 0. */
  offsets: [start: number, end: number][];
}

/** In place of a space. Every word starts with one, also the first. */
const SPACE = "▁";
const [START, END] = ["<bos>", "<eos>"];
const nameOf = (byte: number) => `<0x${byte.toString(16).toUpperCase().padStart(2, "0")}>`;

function assertForm(file: TokenizerFile, has: (piece: string) => boolean): void {
  const { normalizer, pre_tokenizer, post_processor, added_tokens, model } = file;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const marks = post_processor.single.map((part) => {
    const { SpecialToken } = part as { SpecialToken?: { id: string } };
    return SpecialToken?.id ?? "text";
  });
  const expected =
    same(normalizer, { type: "Replace", pattern: { String: " " }, content: SPACE }) &&
    same(pre_tokenizer, { type: "Metaspace", replacement: SPACE, add_prefix_space: true }) &&
    same(marks, [START, "text", END]) &&
    added_tokens.every(
      ({ normalized, lstrip, rstrip, single_word }) =>
        !normalized && !lstrip && !rstrip && !single_word,
    ) &&
    model.type === "BPE" &&
    model.byte_fallback &&
    !model.dropout;
  if (!expected) throw new Error("the tokenizer file has another form than expected");
  for (let byte = 0; byte < 256; byte += 1) {
    // The tab has a piece as a character, and none as a byte.
    if (!has(nameOf(byte)) && !(byte === 9 && has("\t"))) {
      throw new Error(`the tokenizer file has no piece for the byte ${nameOf(byte).slice(1, -1)}`);
    }
  }
}

interface Part {
  name: string;
  start: number;
  end: number;
}

/** `limit` is the most pieces that a text may have, with the two marks. The rest of a longer text is dropped. */
export function bpeTokenizer(file: TokenizerFile): (text: string, limit?: number) => Pieces {
  const ids = new Map(Object.entries(file.model.vocab));
  assertForm(file, (piece) => ids.has(piece));
  const ranks = new Map(file.model.merges.map((merge, rank) => [merge, rank]));
  const fixedIds = new Map(file.added_tokens.map(({ content, id }) => [content, id]));
  // The longest one first, so that three line breaks aren't read as one and two.
  const fixed = new RegExp(
    [...fixedIds.keys()]
      .sort((a, b) => b.length - a.length)
      .map((content) => content.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&"))
      .join("|"),
    "g",
  );
  const encoder = new TextEncoder();

  /** The character, or its bytes if it has no piece of its own. Each byte stands for the whole character. */
  const partsOf = (name: string, start: number, end: number): Part[] =>
    ids.has(name)
      ? [{ name, start, end }]
      : [...encoder.encode(name)].map((byte) => ({ name: nameOf(byte), start, end }));

  /** Join two neighbours until none can be joined, always the earliest merge, and the first place of that. */
  function join(parts: Part[]): Part[] {
    for (;;) {
      let [best, at] = [Number.POSITIVE_INFINITY, -1];
      for (let i = 1; i < parts.length; i += 1) {
        const rank = ranks.get(`${parts[i - 1]?.name} ${parts[i]?.name}`);
        if (rank !== undefined && rank < best) [best, at] = [rank, i - 1];
      }
      const [left, right] = [parts[at], parts[at + 1]];
      if (left === undefined || right === undefined) return parts;
      parts.splice(at, 2, { name: left.name + right.name, start: left.start, end: right.end });
    }
  }

  /** The words of a text without fixed pieces. A space belongs to the word after it. */
  function wordsIn(chars: string[], from: number): Part[][] {
    const words: Part[][] = [];
    for (const [i, char] of chars.entries()) {
      const [start, end] = [from + i, from + i + 1];
      const isSpace = char === " " || char === SPACE;
      // The first word gets a space that isn't in the text. It stands where the first character does.
      if (isSpace || i === 0) words.push(partsOf(SPACE, start, end));
      if (!isSpace) words.at(-1)?.push(...partsOf(char, start, end));
    }
    return words;
  }

  return (text, limit = Number.POSITIVE_INFINITY) => {
    const found: { id: number; start: number; end: number }[] = [];
    let at = 0;
    const read = (part: string) => {
      const chars = [...part];
      for (const word of wordsIn(chars, at)) {
        for (const { name, start, end } of join(word)) {
          found.push({ id: ids.get(name) ?? -1, start, end });
        }
      }
      at += chars.length;
    };
    let last = 0;
    for (const { 0: content, index } of text.matchAll(fixed)) {
      read(text.slice(last, index));
      const { length } = [...content];
      found.push({ id: fixedIds.get(content) ?? -1, start: at, end: at + length });
      at += length;
      last = index + content.length;
    }
    read(text.slice(last));
    const kept = found.slice(0, Math.max(0, limit - 2));
    const mark = (name: string) => ({ id: fixedIds.get(name) ?? -1, start: 0, end: 0 });
    const all = [mark(START), ...kept, mark(END)];
    return {
      ids: all.map(({ id }) => id),
      offsets: all.map(({ start, end }): [number, number] => [start, end]),
    };
  };
}

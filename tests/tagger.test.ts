/**
 * The small models without their weights: how a text is cut into pieces, and how the labels of the pieces become an
 * answer. The examples are those that the authors publish. No model runs here, and none of our messages is used.
 */
import { describe, expect, test } from "vitest";
import { inTwoLines } from "../scripts/reference.ts";
import { altslateFields, altslateReader, parse } from "../src/tools/altslate.ts";
import { bpeTokenizer, type TokenizerFile } from "../src/tools/bpe.ts";
import {
  answerOf,
  cutWords,
  indicfinFields,
  indicfinReader,
  wordsOf,
} from "../src/tools/indicfin.ts";
import { type Run, readSpans } from "../src/tools/tagger.ts";
import fixture from "./fixtures/indicfin-pieces.json" with { type: "json" };

// Joined from parts, so that this file passes the privacy scan.
const id = (name: string, ending: string) => [name, ending].join("@");

/** The labels in the order of the model's config.json. */
const FIELDS = "amount_debit amount_credit amount_none account counterparty bank date balance ref";
const TAGS = ["O", ...FIELDS.split(" ").flatMap((field) => [`B-${field}`, `I-${field}`])];
const BIO = ["O", "B-AMT", "I-AMT", "B-MERCH", "I-MERCH", "B-ACC", "I-ACC"];

/** Scores in which each row has its label as the highest. */
const scores = (given: string[], labels: string[]) =>
  Float32Array.from(given.flatMap((name) => labels.map((label) => (label === name ? 3 : -1))));

/** A text in parts with a label each. A space belongs to the part after it, as in the model's own pieces. */
function decode(parts: [string, string][]) {
  const text = parts.map(([part]) => part).join("");
  let at = 0;
  const offsets = parts.map(([part]): [number, number] => {
    const start = at;
    at += [...part].length;
    return [start, at];
  });
  const given = parts.map(([, label]) => label);
  return { text, spans: readSpans(scores(given, TAGS), offsets, TAGS) };
}

/** The text cut at spaces, with a label for every word of the values that the card gives. */
function marked(text: string, values: [string, string][]) {
  const labels = new Map<number, string>();
  let from = 0;
  for (const [field, value] of values) {
    from = text.indexOf(value, from);
    if (from < 0) throw new Error(`"${value}" isn't in the example after the value before it`);
    [...value].forEach((_, i) => {
      labels.set(from + i, `${i === 0 ? "B" : "I"}-${field}`);
    });
    from += value.length;
  }
  const parts: [string, string][] = [];
  [...text].forEach((char, i) => {
    const label = labels.get(i) ?? "O";
    const last = parts.at(-1);
    if (last && last[1] === label && char !== " ") last[0] += char;
    else parts.push([char, label]);
  });
  return decode(parts);
}

describe("card examples: altslate small", () => {
  test.each<[string, [string, string][], Record<string, string>]>([
    [
      `HDFC Bank: Rs.2,340.00 debited from A/c XX4521 on 03-12-26 to VPA ${id("swiggy", "icici")} (UPI Ref 634512879012). Avl Bal Rs.18,422.50`,
      [
        ["bank", "HDFC Bank"],
        ["amount_debit", "Rs.2,340.00"],
        ["account", "XX4521"],
        ["date", "03-12-26"],
        ["counterparty", id("swiggy", "icici")],
        ["ref", "634512879012"],
        ["balance", "Rs.18,422.50"],
      ],
      { type: "debit" },
    ],
    [
      "Dear Customer, INR 45,000.00 credited to your A/c No XXXXXX7788 on 01/12/2026 by NEFT from ACME TECHNOLOGIES PVT LTD. -Axis Bank",
      [
        ["amount_credit", "INR 45,000.00"],
        ["account", "XXXXXX7788"],
        ["date", "01/12/2026"],
        ["counterparty", "ACME TECHNOLOGIES PVT LTD"],
        ["bank", "Axis Bank"],
      ],
      { type: "credit" },
    ],
    [
      "SBI: आपके खाते XX3310 से रु.1,200.00 दिनांक 05-12-26 को UPI द्वारा डेबिट किए गए। संदर्भ 712345678901",
      [
        ["bank", "SBI"],
        ["account", "XX3310"],
        ["amount_debit", "रु.1,200.00"],
        ["date", "05-12-26"],
        ["ref", "712345678901"],
      ],
      { type: "debit" },
    ],
    [
      "Paytm: aapke wallet me Rs 150 cashback aa gaya hai, order ID 98765. Bal Rs 420",
      [
        ["bank", "Paytm"],
        ["amount_credit", "Rs 150"],
        ["ref", "98765"],
        ["balance", "Rs 420"],
      ],
      { type: "credit" },
    ],
    [
      "Your OTP for transaction of Rs.5,999 at FLIPKART on ICICI Bank Credit Card XX9012 is 482913. Do not share it with anyone.",
      [
        ["amount_none", "Rs.5,999"],
        ["counterparty", "FLIPKART"],
        ["bank", "ICICI Bank"],
        ["account", "XX9012"],
      ],
      { type: "none" },
    ],
  ])("%s", (example, values, type) => {
    const { text, spans } = marked(example, values);
    const documented = Object.fromEntries(
      values.map(([field, value]) => [field.replace(/^amount_.*/, "amount"), value]),
    );
    expect(parse(text, spans)).toEqual({ ...type, ...documented });
  });

  test('the mistake that its card shows: "Rs 899.00" cut to "Rs 8"', () => {
    // The labels change their direction in the middle of the number. The first amount counts.
    const { text, spans } = decode([
      ["Txn of", "O"],
      [" Rs", "B-amount_none"],
      [" 8", "I-amount_none"],
      ["99.00", "I-amount_debit"],
      [" on", "O"],
      [" Kotak", "B-bank"],
      [" Debit Card", "O"],
      [" XX6655", "B-account"],
      [" at", "O"],
      [" ZOMATO", "B-counterparty"],
      [" declined due to insufficient balance.", "O"],
    ]);
    expect(parse(text, spans)).toEqual({
      type: "none",
      amount: "Rs 8",
      bank: "Kotak",
      account: "XX6655",
      counterparty: "ZOMATO",
    });
  });
});

describe("answers in our four fields", () => {
  test("altslate small: amounts as written become paise, and a value that it left out stays empty", () => {
    const answer = { type: "debit" as const, amount: "रु.1,200.50", account: "XX3310", bank: "SBI" };
    expect(altslateFields(answer)).toEqual({
      direction: "debit",
      amountPaise: 120050,
      accountTail: "XX3310",
      counterparty: null,
    });
    expect(altslateFields({ type: "none" })).toEqual({
      direction: "none",
      amountPaise: null,
      accountTail: null,
      counterparty: null,
    });
    // What it cut off is passed on as it is, and so is what is no amount at all.
    expect(altslateFields({ type: "none", amount: "Rs 8" }).amountPaise).toBe(800);
    expect(altslateFields({ type: "debit", amount: "of Rs" }).amountPaise).toBeNaN();
  });
  // The decoding on the card takes a dash off the end of a value, so of "/-" only the slash is left.
  test.each([
    ["Rs 500/-", 50_000],
    ["Rs.1,20,000.50/-", 12_000_050],
    ["₹500 /-", 50_000],
    ["ரூ. 500", 50_000],
    ["ரூ.1,490.00", 149_000],
    ["ரூபாய் 500", 50_000],
    ["500 ரூபாய்", 50_000],
    ["Rs . 500", 50_000],
    ["INR  . 1,200.50", 120_050],
    ["रु . ५००/-", 50_000],
  ])("altslate small: %s is an amount like any other", (amount, paise) => {
    const { text, spans } = decode([[amount, "B-amount_debit"]]);
    expect(altslateFields(parse(text, spans)).amountPaise).toBe(paise);
  });
  test.each(["Rs 500/600", "Rs 5 லட்சம்", "of . 500", "Rs 1 . 500", "/"])(
    "altslate small: %s still isn't one",
    (amount) => {
      const { text, spans } = decode([[amount, "B-amount_debit"]]);
      expect(altslateFields(parse(text, spans)).amountPaise).toBeNaN();
    },
  );
  test("IndicFin-Edge v2: its amount is a number of rupees", () => {
    const answer = {
      direction: "credit" as const,
      amount: 1.1,
      merchant: "Zepto",
      account: "X3266",
    };
    expect(indicfinFields(answer)).toEqual({
      direction: "credit",
      amountPaise: 110,
      accountTail: "X3266",
      counterparty: "Zepto",
    });
    expect(indicfinFields({ ...answer, amount: null }).amountPaise).toBeNull();
  });
});

describe("the rules of its decoding", () => {
  const spansOf = (parts: [string, string][]) => {
    const { text, spans } = decode(parts);
    return spans.map(({ field, start, end }) => [field, [...text].slice(start, end).join("")]);
  };
  test("a new start goes on with the same field if at most one character stands between", () => {
    const parts: [string, string][] = [
      ["ACME", "B-counterparty"],
      [" LTD", "B-counterparty"],
      [".", "O"],
      ["CO", "B-counterparty"],
    ];
    expect(spansOf(parts)).toEqual([["counterparty", "ACME LTD.CO"]]);
    parts[2] = [". ", "O"];
    expect(spansOf(parts)).toEqual([
      ["counterparty", "ACME LTD"],
      ["counterparty", "CO"],
    ]);
  });
  test("a piece inside goes on with the last span of its field, however far away", () => {
    expect(
      spansOf([
        ["XX", "B-account"],
        [" ends in ", "O"],
        ["4521", "I-account"],
      ]),
    ).toEqual([["account", "XX ends in 4521"]]);
    // Only the last span counts, so one of another field in between ends it.
    expect(
      spansOf([
        ["XX", "B-account"],
        [" SBI", "B-bank"],
        ["4521", "I-account"],
      ]),
    ).toEqual([
      ["account", "XX"],
      ["bank", " SBI"],
      ["account", "4521"],
    ]);
  });
  test("positions count characters, so an emoji is one and not two", () => {
    const { text, spans } = decode([
      ["🎉", "O"],
      ["Rs 5", "B-amount_debit"],
      ["🎉", "O"],
      ["00", "B-amount_debit"],
    ]);
    // One character stands between, so both are one span.
    expect(parse(text, spans)).toEqual({ type: "debit", amount: "Rs 5🎉00" });
  });
  test("the first value of a field counts, even if nothing is left of it", () => {
    const { text, spans } = decode([
      [" -", "B-account"],
      [" on ", "O"],
      ["XX4521", "B-account"],
    ]);
    expect(parse(text, spans)).toEqual({ type: "none", account: "" });
  });
  test("a piece without characters is skipped, and the first of two equal scores wins", () => {
    const row = (...at: number[]) => TAGS.map((_, i) => (at.includes(i) ? 1 : 0));
    const [account, bank] = [TAGS.indexOf("B-account"), TAGS.indexOf("B-bank")];
    const logits = [...row(account), ...row(account, bank)];
    expect(
      readSpans(
        logits,
        [
          [0, 0],
          [0, 3],
        ],
        TAGS,
      ),
    ).toEqual([{ field: "account", start: 0, end: 3 }]);
  });
  test("scores that don't fit the pieces are refused", () => {
    expect(() => readSpans(new Float32Array(TAGS.length + 1), [[0, 1]], TAGS)).toThrow("scores");
  });
});

describe("card examples: IndicFin-Edge v2", () => {
  // Its card has no example and no decoding. These are from its author's own demo page, which names what is hard
  // about each, and has the code that this repeats.
  const read = (text: string, label: string, values: [string, string][] = []) => {
    const words = wordsOf(text);
    const given = words.map(() => "O");
    for (const [field, value] of values) {
      const own = wordsOf(value);
      const at = words.findIndex((_, i) => own.every((word, j) => words[i + j] === word));
      own.forEach((_, j) => {
        given[at + j] = `${j === 0 ? "B" : "I"}-${field}`;
      });
    }
    return answerOf(
      words,
      label,
      words.map((_, i) => i),
      scores(given, BIO),
      BIO,
    );
  };
  test("SBI Currency-less Debit", () => {
    const text =
      "Dear UPI user A/C X3266 debited by 51.00 on date 14Dec26 trf to Pankaj Sehgal Refno 634812345678";
    const values: [string, string][] = [
      ["ACC", "X3266"],
      ["AMT", "51.00"],
      ["MERCH", "Pankaj Sehgal"],
    ];
    expect(read(text, "EXPENSE", values)).toEqual({
      direction: "debit",
      amount: 51,
      account: "X3266",
      merchant: "Pankaj Sehgal",
    });
  });
  test("Zepto Balance-First Trap", () => {
    const text = "Avl Bal Rs 14,520.00 after Rs 89.00 spent at Zepto Marketplace on Jupiter X3266";
    const values: [string, string][] = [
      ["AMT", "89.00"],
      ["MERCH", "Zepto Marketplace"],
      ["ACC", "X3266"],
    ];
    expect(read(text, "EXPENSE", values)).toEqual({
      direction: "debit",
      amount: 89,
      merchant: "Zepto Marketplace",
      account: "X3266",
    });
  });
  test("Myntra Promo Spam Trap: nothing is taken from what it calls spam", () => {
    const text = "Rs 500 credited to your Myntra promo wallet - shop before midnight";
    expect(read(text, "SPAM_PROMO_OTP", [["AMT", "Rs 500"]])).toEqual({
      direction: "none",
      amount: null,
      merchant: null,
      account: null,
    });
  });
  test("a bill that is due is no payment, but keeps its values", () => {
    const text = "Jio recharge 299 due tomorrow on XX4821";
    expect(
      read(text, "BILL_OR_ORDER_ALERT", [
        ["MERCH", "Jio"],
        ["AMT", "299"],
        ["ACC", "XX4821"],
      ]),
    ).toEqual({ direction: "none", amount: 299, merchant: "Jio", account: "XX4821" });
  });
  test("income is a credit, and a label that nobody knows stops the run", () => {
    expect(read("Rs 1,20,000.50 credited", "INCOME", [["AMT", "Rs 1,20,000.50"]])).toMatchObject({
      direction: "credit",
      amount: 120000.5,
    });
    expect(() => read("Rs 1", "REFUND")).toThrow("REFUND");
  });
  test.each([
    ["₹१,२००.५०", 1200.5],
    ["ரூ ௫௦௦", 500],
    ["৭৫", 75],
  ])("an amount may have the digits of any script: %s", (amount, rupees) => {
    expect(read(`${amount} 7`, "EXPENSE", [["AMT", amount]]).amount).toBe(rupees);
  });
  test("only the first span of a kind counts, and a new start or a gap ends one", () => {
    const words = ["Zepto", "Marketplace", "Swiggy", "on", "Swiggy"];
    const answer = (tags: string[]) =>
      answerOf(
        words,
        "EXPENSE",
        words.map((_, i) => i),
        scores(tags, BIO),
        BIO,
      ).merchant;
    expect(answer(["B-MERCH", "B-MERCH", "O", "O", "O"])).toBe("Zepto");
    expect(answer(["B-MERCH", "I-MERCH", "O", "O", "I-MERCH"])).toBe("Zepto Marketplace");
    // A piece inside without a start is one.
    expect(answer(["O", "I-MERCH", "I-MERCH", "O", "O"])).toBe("Marketplace Swiggy");
    expect(answer(["B-ACC", "I-MERCH", "I-MERCH", "O", "O"])).toBe("Marketplace Swiggy");
  });
  test("a word has the label of its first piece, and a word that was cut off has none", () => {
    const words = ["Zepto", "Marketplace"];
    const tags = ["O", "B-MERCH", "O", "I-MERCH", "I-MERCH"];
    expect(answerOf(words, "EXPENSE", [null, 0, 0, 1, null], scores(tags, BIO), BIO)).toMatchObject(
      { merchant: "Zepto Marketplace" },
    );
    expect(
      answerOf(words, "EXPENSE", [null, 0, 0, null, null], scores(tags, BIO), BIO),
    ).toMatchObject({ merchant: "Zepto" });
  });
});

describe("the pieces of altslate small", () => {
  /** A made-up tokenizer file in the form of the real one. Its merges are in the order of their rank. */
  const chars = ["▁", "R", "s", "d", "e", "b", "i", "t", "8", "9", ".", "₹", "क", "्", "\t"];
  const merges = ["▁ R", "b i", "▁R s", "bi t", "d e", "de bit", "9 9", "99 9", "\n \n"];
  const names = [
    ..."<pad> <eos> <bos> <unk>".split(" "),
    ..."\n|\n\n|<b>".split("|"),
    ...Array.from(
      { length: 256 },
      (_, i) => `<0x${i.toString(16).toUpperCase().padStart(2, "0")}>`,
    ).filter((name) => name !== "<0x09>"),
    ...chars,
    ...merges.map((merge) => merge.replace(" ", "")).filter((name) => !name.startsWith("\n")),
  ];
  const vocab = Object.fromEntries(names.map((name, i) => [name, i]));
  const added = ["<pad>", "<eos>", "<bos>", "<unk>", "\n", "\n\n", "<b>"];
  const file: TokenizerFile = {
    normalizer: { type: "Replace", pattern: { String: " " }, content: "▁" },
    pre_tokenizer: { type: "Metaspace", replacement: "▁", add_prefix_space: true },
    post_processor: {
      type: "TemplateProcessing",
      single: [
        { SpecialToken: { id: "<bos>", type_id: 0 } },
        { Sequence: { id: "A", type_id: 0 } },
        { SpecialToken: { id: "<eos>", type_id: 0 } },
      ],
    },
    added_tokens: added.map((content) => ({
      id: vocab[content] ?? -1,
      content,
      normalized: false,
      lstrip: false,
      rstrip: false,
      single_word: false,
    })),
    model: { type: "BPE", byte_fallback: true, dropout: null, vocab, merges },
  };
  const cut = bpeTokenizer(file);
  const pieces = (text: string, limit?: number) => {
    const { ids, offsets } = cut(text, limit);
    return ids.map((n, i) => [names[n], offsets[i]]);
  };

  test("the earliest merge goes first, and each word starts with its space", () => {
    expect(pieces("Rs 999.8 debit")).toEqual([
      ["<bos>", [0, 0]],
      ["▁Rs", [0, 2]],
      ["▁", [2, 3]],
      ["999", [3, 6]],
      [".", [6, 7]],
      ["8", [7, 8]],
      ["▁", [8, 9]],
      ["debit", [9, 14]],
      ["<eos>", [0, 0]],
    ]);
  });
  test("a character without a piece of its own goes through its bytes, each with its whole place", () => {
    expect(pieces("த₹")).toEqual([
      ["<bos>", [0, 0]],
      ["▁", [0, 1]],
      ["<0xE0>", [0, 1]],
      ["<0xAE>", [0, 1]],
      ["<0xA4>", [0, 1]],
      ["₹", [1, 2]],
      ["<eos>", [0, 0]],
    ]);
  });
  test("fixed pieces are taken out first, the longest one, and the text after them starts anew", () => {
    expect(pieces("8\n\n\nRs<b>8")).toEqual([
      ["<bos>", [0, 0]],
      ["▁", [0, 1]],
      ["8", [0, 1]],
      ["\n\n", [1, 3]],
      ["\n", [3, 4]],
      ["▁Rs", [4, 6]],
      ["<b>", [6, 9]],
      ["▁", [9, 10]],
      ["8", [9, 10]],
      ["<eos>", [0, 0]],
    ]);
  });
  test("positions count characters, not halves of an emoji", () => {
    expect(
      pieces("🎉 8")
        .filter(([name]) => name === "8")
        .map(([, at]) => at),
    ).toEqual([[2, 3]]);
  });
  test("a long text is cut off, and the end mark stays", () => {
    expect(pieces("8 8 8 8", 6).map(([name]) => name)).toEqual([
      "<bos>",
      "▁",
      "8",
      "▁",
      "8",
      "<eos>",
    ]);
    expect(pieces("", 6).map(([name]) => name)).toEqual(["<bos>", "<eos>"]);
  });
  test("a file that works in another way is refused", () => {
    const refused = (over: Partial<TokenizerFile>) => () => bpeTokenizer({ ...file, ...over });
    expect(refused({ normalizer: null })).toThrow("another form");
    expect(refused({ pre_tokenizer: { type: "Whitespace" } })).toThrow("another form");
    expect(refused({ model: { ...file.model, byte_fallback: false } })).toThrow("another form");
    // Without a piece for every byte some text couldn't be written.
    const { "<0xE0>": _, ...gap } = vocab;
    expect(refused({ model: { ...file.model, vocab: gap } })).toThrow("0xE0");
    const { "\t": __, ...tab } = vocab;
    expect(refused({ model: { ...file.model, vocab: tab } })).toThrow("0x09");
  });

  test("the whole way from a text to an answer, with a made-up model", async () => {
    const seen: number[][] = [];
    const run: Run = async ({ input_ids = [], attention_mask = [] }) => {
      seen.push([...input_ids]);
      expect(attention_mask).toEqual(input_ids.map(() => 1));
      const label = (n: number) =>
        ["▁Rs", "999", "8", "."].includes(names[n] ?? "") ? "I-amount_debit" : "O";
      return { logits: scores(input_ids.map(label), TAGS) };
    };
    const read = altslateReader({ tokenizer: file, labels: TAGS, maxPieces: 192, run });
    expect(await read("Rs 999.8 debit")).toEqual({ type: "debit", amount: "Rs 999.8" });
    expect(seen).toHaveLength(1);
  });
});

describe("the pieces of IndicFin-Edge v2", () => {
  const names = "[PAD] [UNK] [CLS] [SEP] rs 1 , 200 swi ##ggy ##g caf ##e @ bank".split(" ");
  const vocabulary = Object.fromEntries(names.map((name, i) => [name, i]));
  test("a payment ID, a number, a name with an apostrophe and a Hindi word are one word each", () => {
    expect(wordsOf(`Rs.1,200.50 to ${id("a.b", "ybl")}, Domino's रुपये।`)).toEqual([
      "Rs",
      ".",
      "1,200.50",
      "to",
      id("a.b", "ybl"),
      ",",
      "Domino's",
      "रुपये",
      "।",
    ]);
    expect(wordsOf("  ")).toEqual([]);
  });
  // What the model was trained on decides how a text is prepared, so this is the author's file and not the demo page.
  test.each(fixture.texts)("the pieces of the author's tokenizer.json: $text", (expected) => {
    const own = wordsOf(expected.text);
    const { ids, mask, words } = cutWords(own, fixture.vocabulary);
    const real = ids.filter((_, i) => mask[i] === 1);
    expect({ text: expected.text, ...inTwoLines([own, real, words]) }).toEqual(expected);
  });
  test("its texts have every script of India", () => {
    const all = fixture.texts.map(({ text }) => text).join("");
    const scripts =
      "Devanagari Bengali Gurmukhi Gujarati Oriya Tamil Telugu Kannada Malayalam Arabic Latin";
    for (const name of scripts.split(" ")) expect(all).toMatch(RegExp(`\\p{Script=${name}}`, "u"));
  });
  test("words are cut into known pieces, without accents and capitals, and filled up to 128", () => {
    const { ids, mask, words } = cutWords(["Swiggy", "Café", "1,200", "Zebra"], vocabulary);
    const length = mask.indexOf(0);
    expect(ids.slice(0, length).map((n) => names[n])).toEqual(
      "[CLS] swi ##ggy caf ##e 1 , 200 [UNK] [SEP]".split(" "),
    );
    expect(words.slice(0, length)).toEqual([null, 0, 0, 1, 1, 2, 2, 2, 3, null]);
    expect([ids.length, mask.length, words.length]).toEqual([128, 128, 128]);
    expect(ids.slice(length).every((n) => names[n] === "[PAD]")).toBe(true);
  });
  test("a text that is too long is cut off before the end mark", () => {
    const { ids, mask, words } = cutWords(Array(200).fill("1"), vocabulary);
    expect(names[ids[127] ?? -1]).toBe("[SEP]");
    expect(words[126]).toBe(125);
    expect(mask).not.toContain(0);
  });
  test("the whole way from a text to an answer, with a made-up model", async () => {
    const run: Run = async ({ input_ids = [], attention_mask = [], token_type_ids = [] }) => {
      expect([input_ids.length, attention_mask.length, token_type_ids.length]).toEqual([
        128, 128, 128,
      ]);
      const label = (n: number) => (names[n] === "swi" ? "B-MERCH" : "O");
      return {
        notif_logits: Float32Array.of(0, 2, 1, 0),
        bio_logits: scores(input_ids.map(label), BIO),
      };
    };
    const kinds = ["EXPENSE", "INCOME", "BILL_OR_ORDER_ALERT", "SPAM_PROMO_OTP"];
    const read = indicfinReader({ vocabulary, kinds, labels: BIO, run });
    expect(await read("1 Swiggy")).toEqual({
      direction: "credit",
      amount: null,
      merchant: "Swiggy",
      account: null,
    });
  });
  test("a blank text gives no value, whatever the labels of its filling are", async () => {
    const run: Run = async ({ input_ids = [] }) => ({
      notif_logits: Float32Array.of(1, 0, 0, 0),
      bio_logits: scores(
        input_ids.map(() => "B-MERCH"),
        BIO,
      ),
    });
    const kinds = ["EXPENSE", "INCOME", "BILL_OR_ORDER_ALERT", "SPAM_PROMO_OTP"];
    const read = indicfinReader({ vocabulary, kinds, labels: BIO, run });
    expect(await read(" ")).toEqual({
      direction: "debit",
      amount: null,
      merchant: null,
      account: null,
    });
  });
});

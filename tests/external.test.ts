import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import summary from "../data/outside-sets.json" with { type: "json" };
import overlapAudit from "../data/overlap-audit.json" with { type: "json" };
import lock from "../data/sources.lock.json" with { type: "json" };
import { fetchPinned, writeCounts } from "../scripts/pinned.ts";
import { clusterInterval, intervalRows } from "../src/core/bootstrap.ts";
import { scoreMessage } from "../src/core/score.ts";
import { toolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { auditFrom, countOverlap } from "../src/external/audit.ts";
import {
  cachedFile,
  loadExternal,
  loadSet,
  type OutsideSet,
  readPinned,
  readSet,
  SET_NAMES,
  SETS,
  type SetName,
  toGroup,
} from "../src/external/load.ts";
import { COPIES_AN_ALERT, CORPUS_LEFT_OUT, publishedGold } from "../src/external/map.ts";
import { CORPUS, HARD, listHash } from "../src/external/meaning.ts";
import { outcomeOf, outcomesFile, readAsPayment } from "../src/external/outcomes.ts";
import { paymentResult } from "../src/external/results.ts";
import { groupByWording, sameWording } from "../src/external/roots.ts";
import { summarise } from "../src/external/summary.ts";

/** Hand-made rows in the shape of each file. None of this text comes from a published set. */
const paisa = (id: string, sms: string, label: object = {}, rest: object = {}) =>
  JSON.stringify({
    id,
    lang: "en",
    category: "hard",
    template_id: null,
    sms,
    label: {
      type: "transaction",
      direction: null,
      amount: null,
      currency: null,
      merchant: null,
      account_last4: null,
      ...label,
    },
    ...rest,
  });
const corpusRow = (id: string, raw_sms: string, expected: object = {}, rest: object = {}) => ({
  id,
  source_ids: ["omoi_mit"],
  kind: "debit",
  rail: "upi",
  bank_or_app: "Kaveri",
  sender_header: "KAVERI",
  raw_sms,
  expected: {
    direction: "debit",
    currency: "INR",
    transaction_amount_paise: 1200,
    merchant: null,
    account_last4: null,
    card_last4: null,
    ...expected,
  },
  ...rest,
});
const corpus = (...rows: object[]) => readSet("payment-corpus", JSON.stringify({ rows }));
const SCAM_HEAD =
  "row_id,text,label,original_label,scam_type,language,generator,topic,audit_action\n";

const only = ({ messages }: OutsideSet) => {
  const [message] = messages;
  if (messages.length !== 1 || message === undefined) throw new Error("expected one message");
  return message;
};

describe("mapping: messages with exact labels", () => {
  const debit = {
    direction: "debit",
    amount: 1019.99,
    currency: "INR",
    merchant: "Tea Corner",
    account_last4: "107",
  };

  test("a payment keeps its four fields", () => {
    const text = "Rs 1,019.99, went to Tea Corner from a/c XX107";
    const message = only(readSet("paisaparse-hard", paisa("hard-en-900", text, debit)));
    expect(message).toMatchObject({
      id: "hard-en-900",
      split: "paisaparse-hard",
      lang: "en",
      text,
      sender: "",
      gold: {
        direction: "debit",
        amountPaise: 101999,
        accountTail: ["107"],
        counterparty: ["Tea Corner"],
      },
    });
  });

  test.each([
    ["a failed payment", { ...debit, direction: null }],
    ["a password", { ...debit, type: "otp", direction: null }],
    ["a scam", { type: "scam" }],
  ])("%s is none, and its other values are dropped", (_, label) => {
    const { gold } = only(readSet("paisaparse-test", paisa("s2-90000", "Not paid", label)));
    expect(gold).toEqual({
      direction: "none",
      amountPaise: null,
      accountTail: [],
      counterparty: [],
      spans: {},
    });
  });

  test("a payment in another currency is left out, because our amounts are in paise", () => {
    const row = paisa("hard-en-901", "USD 20 spent", { ...debit, currency: "USD" });
    expect(readSet("paisaparse-hard", row)).toMatchObject({
      messages: [],
      leftOut: [{ id: "hard-en-901", reason: "other-currency" }],
    });
  });

  test.each([19.99, 1.15, 8.29, 1019.99, 4.35])("%s rupees keep their last paisa", (amount) => {
    // Times 100 each is a little less than a whole number, or a little more.
    const text = `Rs ${amount.toFixed(2)} paid`;
    const label = { direction: "debit", amount, currency: "INR" };
    const { gold } = only(readSet("paisaparse-hard", paisa("hard-en-900", text, label)));
    expect(gold.amountPaise).toBe(Number(amount.toFixed(2).replace(".", "")));
  });

  test("a label whose value isn't in its text stops the run without quoting either", () => {
    for (const [label, field] of [
      [{ amount: 1019.98 }, "amount"],
      [{ account_last4: "108" }, "account"],
      [{ merchant: "Tea Corners" }, "name"],
    ] as const) {
      const row = paisa("hard-en-900", "Rs 1,019.99 went to Tea Corner from a/c XX107", {
        ...debit,
        ...label,
      });
      expect(() => readSet("paisaparse-hard", row)).toThrow(
        new RegExp(`^hard-en-900: the ${field} isn't in the text$`),
      );
    }
  });

  test("languages have our names, and Tamil has its own", () => {
    const rows = ["en", "hi-Latn", "hi", "ta"].map((lang, i) =>
      paisa(`s2-9000${i}`, `Hello ${i}`, {}, { lang }),
    );
    const { messages } = readSet("paisaparse-test", rows.join("\n"));
    expect(messages.map(({ lang }) => lang)).toEqual(["en", "hinglish", "hi", "ta"]);
  });

  test("an unknown kind, direction or language stops the run without quoting the row", () => {
    for (const row of [
      paisa("s2-90001", "Secret words", { type: "novel" }),
      paisa("s2-90001", "Secret words", { direction: "sideways" }),
      paisa("s2-90001", "Secret words", {}, { lang: "fr" }),
      paisa("s2-90001", "Secret words", { ...debit, type: "scam" }),
    ]) {
      expect(() => readSet("paisaparse-test", row)).toThrow(/^s2-90001/);
      expect(() => readSet("paisaparse-test", row)).not.toThrow(/Secret/);
    }
  });
});

describe("mapping: the payment corpus", () => {
  test("a payment keeps its fields, its sender and the tools that it was informed by", () => {
    const row = corpusRow(
      "upi-a-001",
      "Rs 12 paid to Tea Corner from card 4321",
      { merchant: "TEA CORNER", card_last4: "4321" },
      { source_ids: ["omoi_mit", "transaction_sms_parser_mit", "pennywise_agpl_pattern"] },
    );
    const message = only(corpus(row));
    expect(message).toMatchObject({
      sender: "KAVERI",
      bank: "Kaveri",
      informedBy: ["omoi", "pennywise"],
      changes: [],
      gold: { amountPaise: 1200, accountTail: ["4321"], counterparty: ["TEA CORNER"] },
    });
  });

  test("a payment to come is none, and a completed reversal is a credit", () => {
    const { messages } = corpus(
      corpusRow("a-001", "Rs 12 will go", { direction: "future" }, { kind: "upcoming" }),
      corpusRow("b-002", "Rs 12 came back", { direction: "reversal" }, { kind: "reversal" }),
    );
    expect(messages.map(({ gold }) => gold.direction)).toEqual(["none", "credit"]);
    expect(messages.map(({ changes }) => changes)).toEqual([[], ["reversal-is-credit"]]);
  });

  test.each([
    ["whole-payment-id", "Rs 12 to teatest1234@ybl. Ref 5", "teatest1234", ["teatest1234@ybl"], {}],
    ["not-a-name", "Rs 12 taken at ATM PARK ROAD", "ATM PARK ROAD", [], { rail: "atm" }],
    ["not-a-name", "Rs 12 taken as locker fee", "LOCKER FEE", [], {}],
    ["not-a-name", "Rs 12 has reached your card", "CREDIT CARD PAYMENT", [], {}],
    ["name-inside", "Rs 12 came (TEA CORP SALARY)", "TEA CORP SALARY", ["TEA CORP"], {}],
  ])(
    "%s: the name follows our guide, and the row says so",
    (change, text, merchant, names, rest) => {
      const message = only(corpus(corpusRow("a-001", text, { merchant }, rest)));
      expect(message.gold.counterparty).toEqual(names);
      expect(message.changes).toEqual([change]);
    },
  );

  test("a line break written as two characters becomes a line break", () => {
    const message = only(corpus(corpusRow("a-001", "Rs 12 sent\\nfrom you")));
    expect(message.text).toBe("Rs 12 sent\nfrom you");
    expect(message.changes).toEqual(["line-breaks"]);
  });

  test("a sender that only says unknown is no sender", () => {
    const message = only(
      corpus(corpusRow("a-001", "Rs 12", {}, { sender_header: "UNKNOWN_PHONE" })),
    );
    expect(message.sender).toBe("");
    expect(toolInput(message).sender).toBeNull();
  });

  test("the published label stays beside ours", () => {
    const [id, reversal] = corpus(
      corpusRow("a-001", "Rs 12 to teatest1234@ybl. Ref 5", { merchant: "teatest1234" }),
      corpusRow("b-002", "Rs 12 came back", { direction: "reversal" }),
    ).messages;
    if (!id || !reversal) throw new Error("expected two messages");
    expect(id.published).toEqual({
      direction: "debit",
      amountPaise: 1200,
      accountTail: [],
      counterparty: ["teatest1234"],
    });
    expect(publishedGold(id).counterparty).toEqual(["teatest1234"]);
    expect(reversal.published.direction).toBe("reversal");
    expect(publishedGold(reversal).direction).toBe("credit");
  });

  test("a payment in another currency is left out", () => {
    const { messages, leftOut } = corpus(corpusRow("a-001", "AED 12 paid", { currency: "AED" }));
    expect(messages).toEqual([]);
    expect(leftOut).toEqual([{ id: "a-001", reason: "other-currency" }]);
  });

  test.each([
    ["wallet-cashback-032", "label-against-guide"],
    ["no-amount-055", "label-against-guide"],
    ["amount-over-cap-057", "label-against-guide"],
    ["wallet-topup-033", "guide-cannot-settle"],
    ["mobile-recharge-052", "guide-cannot-settle"],
    ["personal-contact-054", "guide-cannot-settle"],
  ])("%s and its variants are left out", (id, reason) => {
    const rows = [corpusRow(id, "Rs 12"), corpusRow(`${id}-v1`, "Rs 12", {}, { variant_of: id })];
    expect(corpus(...rows).leftOut).toEqual([
      { id, reason },
      { id: `${id}-v1`, reason },
    ]);
    expect(CORPUS_LEFT_OUT.size).toBe(6);
  });

  test("rows that our guide can't settle are left out with a reason, and so are their variants", () => {
    const set = corpus(
      corpusRow("wallet-cashback-032", "One", { direction: "none" }),
      corpusRow(
        "wallet-cashback-032-v1",
        "Two",
        { direction: "none" },
        { variant_of: "wallet-cashback-032" },
      ),
    );
    expect(set.messages).toEqual([]);
    expect(set.leftOut).toEqual([
      { id: "wallet-cashback-032", reason: "label-against-guide" },
      { id: "wallet-cashback-032-v1", reason: "label-against-guide" },
    ]);
  });
});

describe("mapping: scam messages", () => {
  const file = (...rows: string[]) => readSet("scam-text", `${SCAM_HEAD}${rows.join("\n")}\n`);

  test("only scam rows are used, all are none, and quotes and line breaks survive", () => {
    const { rows, messages } = file(
      '00000000000a,"You ""won"", pay\nnow",scam,scam,lottery,te_en,x/y,lottery,keep',
      "00000000000b,Your parcel is here,safe,safe,none,en,x/y,everyday,keep",
    );
    expect(rows).toBe(1);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      id: "00000000000a",
      text: 'You "won", pay\nnow',
      lang: "te-en",
      kind: "lottery",
      gold: { direction: "none" },
    });
  });

  test("a copy of a real alert that shows no sign of the scam is left out", () => {
    const { leftOut } = file(
      "e2866c10585a,Made up here,scam,scam,fake_bank_otp,en,x/y,fake_bank_otp,keep",
    );
    expect(leftOut).toEqual([{ id: "e2866c10585a", reason: "copies-an-alert" }]);
  });

  test("every copy of an alert is left out, by the IDs in the committed counts", () => {
    const ids = summary["scam-text"].leftOut["copies-an-alert"];
    expect(ids).toHaveLength(7);
    expect(new Set(ids)).toEqual(COPIES_AN_ALERT);
    const { messages, leftOut } = file(
      ...ids.map((id) => `${id},Made up here,scam,scam,fake_bank_otp,en,x/y,fake_bank_otp,keep`),
    );
    expect(messages).toEqual([]);
    expect(leftOut.map(({ id }) => id)).toEqual(ids);
  });

  test("a file with other columns is refused", () => {
    expect(() => readSet("scam-text", "id,message\n1,Hello\n")).toThrow("columns");
  });
});

test("each set says how it differs from our own messages and labels", () => {
  for (const name of SET_NAMES) {
    const { differences } = SETS[name];
    expect(new Set(differences).size).toBe(differences.length);
    expect(differences.length).toBeGreaterThan(0);
  }
  const all = (name: SetName) => SETS[name].differences.join(" ");
  expect(all("paisaparse-test")).toMatch(/without a sender.*interval by bank.*only as written/);
  expect(all("paisaparse-hard")).toMatch(/public scheme.*US dollars/);
  expect(all("payment-corpus")).toMatch(/payment ID.*names somebody.*reversal.*left out/);
  expect(all("scam-text")).toContain("a real alert may read the same");
});

test("a set that lacks a label isn't scored on that field", () => {
  expect(SETS["scam-text"].fields).toEqual(["direction"]);
  expect(SETS["paisaparse-warning"].fields).toEqual(["direction"]);
  expect(SETS["payment-corpus"].fields).toHaveLength(4);
});

describe("roots", () => {
  const words = "one two three four five six seven eight nine ten".split(" ");

  test("two texts share a wording from 60% of the longer one's words, in order", () => {
    const enough = [...words.slice(0, 6), ..."aa bb cc dd".split(" ")].join(" ");
    const less = [...words.slice(0, 5), ..."aa bb cc dd ee".split(" ")].join(" ");
    expect(sameWording(words.join(" "), enough)).toBe(true);
    expect(sameWording(words.join(" "), less)).toBe(false);
    // 7 of 12 words are 58%, and 6 of 10 are exactly 60%.
    const twelve = [...words, "eleven", "twelve"];
    const seven = [...twelve.slice(0, 7), ..."aa bb cc dd ee".split(" ")];
    expect(sameWording(twelve.join(" "), seven.join(" "))).toBe(false);
    const eight = [...twelve.slice(0, 8), ..."aa bb cc dd".split(" ")];
    expect(sameWording(twelve.join(" "), eight.join(" "))).toBe(true);
    // The same words in another order are not the same wording.
    expect(sameWording(words.join(" "), words.toReversed().join(" "))).toBe(false);
  });

  test("amounts, dates and account numbers don't count as wording", () => {
    expect(sameWording("Paid Rs 5 on 1-2-26", "Paid INR 7,000.00 on 11-Dec-2026")).toBe(true);
  });

  const roots = (set: SetName, rows: [id: string, sms: string, direction?: string][]) =>
    readSet(
      set,
      rows
        .map(([id, sms, direction = null]) =>
          paisa(id, sms, { direction, amount: 1, currency: "INR" }),
        )
        .join("\n"),
    ).messages.map(({ root }) => root);

  test("wording links rows through others", () => {
    const [a, b, c, d] = roots("paisaparse-hard", [
      ["hard-en-900", "one two three four five"],
      ["hard-en-901", "one two three aa bb"],
      ["hard-en-902", "xx two three aa bb"],
      ["hard-en-903", "nothing like any of them here"],
    ]);
    expect(b).toBe(a);
    expect(c).toBe(a);
    expect(d).not.toBe(a);
  });

  test("a name that the publisher gives is a value and not wording", () => {
    const named = (name: string) => ({ text: `Paid to ${name} today`, names: [name] });
    const texts = [named("Lotus Paper And Ink House"), named("Leo"), named("leotest1234@ybl")];
    expect(groupByWording(texts)).toEqual([0, 0, 0]);
    expect(groupByWording(texts.map(({ text }) => ({ text, names: [] })))).not.toEqual([0, 0, 0]);
    // The part of a payment ID after the "@" goes with the name before it.
    expect(
      groupByWording([
        { text: "Sent Leo", names: ["Leo"] },
        { text: "Sent leotest1234@ybl", names: ["leotest1234"] },
      ]),
    ).toEqual([0, 0]);
  });

  test("templates of one subject share a root in every language, and other subjects don't", () => {
    const rows = [
      ["en/tea/3", "The kettle is on"],
      ["ta/tea/2", "வணக்கம் நண்பரே"],
      ["hi/rain/2", "आज बारिश होगी"],
    ].map(([template_id, sms], i) => paisa(`s2-9000${i}`, sms ?? "", {}, { template_id }));
    const [a, b, c] = readSet("paisaparse-test", rows.join("\n")).messages.map(({ root }) => root);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  test("translations share a root, although no word is the same", () => {
    const [a, b, c] = roots("paisaparse-warning", [
      ["warn-en-003", "Keep your code secret"],
      ["warn-hi-003", "अपना कोड छिपाकर रखें"],
      ["warn-hi-004", "कल शाखा बंद रहेगी"],
    ]);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  test.each([
    // 38 messages in each of four languages, and 58 originals.
    ["paisaparse-hard", HARD, /^(?:en|hi-Latn|hi|ta)-0(?:[0-2]\d|3[0-7])$/],
    ["payment-corpus", CORPUS, /^0(?:0[1-9]|[1-4]\d|5[0-8])$/],
  ] as const)("%s: the list of messages that say the same is sound", (name, list, form) => {
    const ids = list.flat();
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => !form.test(id))).toEqual([]);
    for (const group of list) expect(group.length).toBeGreaterThan(1);
    // An ID that is dropped or changed needs new counts, which need the downloads.
    expect(summary[name].meaningList).toBe(listHash(name));
  });

  test("messages of the payment corpus on the list share a root, and so do their copies", () => {
    const none = { direction: "none", transaction_amount_paise: null };
    const [a, b, c] = corpus(
      corpusRow("x-036", "The kettle is on", none),
      corpusRow("y-037-v1", "Come and have tea", none, { variant_of: "y-037" }),
      corpusRow("z-038", "Rain is expected", none),
    ).messages.map(({ root }) => root);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  test("scams of one kind share a root in every language, and others don't", () => {
    const rows = [
      "00000000000a,Pay the fee for your prize now,scam,scam,lottery,en,x,lottery,keep",
      "00000000000b,Big win! Call us,scam,scam,lottery,en,x,lottery,keep",
      "00000000000c,Your parcel waits at the border,scam,scam,courier_customs,en,x,y,keep",
      "00000000000d,Aapki lottery lagi hai,scam,scam,lottery,hinglish,x,lottery,keep",
    ];
    const { messages } = readSet("scam-text", `${SCAM_HEAD}${rows.join("\n")}\n`);
    const [a, b, c, d] = messages.map(({ root }) => root);
    expect(b).toBe(a);
    expect(d).toBe(a);
    expect(c).not.toBe(a);
  });

  test("a payment and a message without one never share a root, or no interval could be drawn", () => {
    const set = readSet(
      "paisaparse-hard",
      [
        paisa("hard-en-900", "Rs 5 to Tea Corner went", { direction: "debit", currency: "INR" }),
        paisa("hard-en-901", "Rs 5 to Tea Corner failed"),
      ].join("\n"),
    );
    const [a, b] = set.messages;
    expect(a?.root).not.toBe(b?.root);
    expect(set.crossing).toBe(1);
    const rows = intervalRows(
      set.messages.map((message) => ({ message, value: 1 })),
      "root",
    );
    expect(clusterInterval(rows).mean).toBe(1);
  });
});

describe("a set with few independent payments", () => {
  const letters = "abcdefghijk".split("");
  /** Messages that share no word. */
  const set = (payments: number) =>
    readSet(
      "paisaparse-hard",
      [
        ...letters.slice(0, payments).map((letter, i) =>
          paisa(`hard-en-9${10 + i}`, `Rs 5 ${letter}a ${letter}b ${letter}c`, {
            direction: "debit",
            amount: 5,
            currency: "INR",
          }),
        ),
        paisa("hard-en-900", "Nothing was paid"),
      ].join("\n"),
    ).messages;
  const items = (payments: number) => set(payments).map((message) => ({ message, right: true }));

  test("9 roots give counts and no interval, and 10 give one", () => {
    expect(paymentResult(items(9))).toEqual({ payments: 9, right: 9, roots: 9, interval: null });
    expect(paymentResult(items(10))).toMatchObject({ roots: 10, interval: { mean: 1 } });
    // Part of a larger set.
    expect(paymentResult(items(10).slice(1)).interval).toBeNull();
  });

  test("the scoring code refuses an interval for them as well", () => {
    const rows = (payments: number, all: boolean) =>
      set(payments)
        .filter(({ gold }) => all || gold.direction !== "none")
        .map((message) => ({ message, value: 1 }));
    expect(() => intervalRows(rows(9, false), "root")).toThrow("too few independent payments");
    expect(() => intervalRows(rows(9, false), "bank")).toThrow("too few independent payments");
    expect(intervalRows(rows(9, true), "root")).toHaveLength(10);
    expect(intervalRows(rows(10, false), "root")).toHaveLength(10);
  });
});

describe("a file that isn't the pinned one", () => {
  const folder = mkdtempSync(join(tmpdir(), "outside-"));

  test("a changed file is refused, without quoting it", () => {
    const path = join(folder, "rows.jsonl");
    writeFileSync(path, "Secret words");
    const sha256 = createHash("sha256").update("Secret words").digest("hex");
    expect(readPinned(path, sha256)).toBe("Secret words");
    writeFileSync(path, "Secret words.");
    expect(() => readPinned(path, sha256)).toThrow("is not the pinned file");
    expect(() => readPinned(path, sha256)).not.toThrow(/Secret/);
  });

  test("a download with another content is refused on arrival and not kept", async () => {
    const cache = mkdtempSync(join(folder, "get-"));
    const { source, file } = SETS["paisaparse-warning"];
    const { path } = cachedFile(source, file, cache);
    const get = async () => Buffer.from("Secret words");
    await expect(fetchPinned(source, file, { cache, get })).rejects.toThrow(
      "is not the pinned file",
    );
    expect(existsSync(path)).toBe(false);
    expect(existsSync(`${path}.part`)).toBe(false);
    // One that is there already is checked too.
    writeFileSync(path, "{}");
    await expect(fetchPinned(source, file, { cache, get })).rejects.toThrow(
      "is not the pinned file",
    );
  });

  test("--check fails for other counts and changes nothing", () => {
    const before = process.exitCode;
    const path = join(folder, "counts.json");
    try {
      process.exitCode = undefined;
      writeCounts("counts.json", { rows: 1 }, { folder, check: false });
      writeCounts("counts.json", { rows: 1 }, { folder, check: true });
      expect(process.exitCode).toBeUndefined();
      writeCounts("counts.json", { rows: 2 }, { folder, check: true });
      expect(process.exitCode).toBe(1);
      expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({ rows: 1 });
    } finally {
      process.exitCode = before;
    }
  });

  test.each(SET_NAMES)("%s is refused if it was changed, and if it is missing", (name) => {
    const cache = mkdtempSync(join(folder, "cache-"));
    expect(() => loadExternal(name, cache)).toThrow("npm run outside-sets");
    const path = cachedFile(SETS[name].source, SETS[name].file, cache).path;
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, "{}");
    expect(() => loadExternal(name, cache)).toThrow("is not the pinned file");
  });
});

describe("outcomes carry no text", () => {
  const text = "Rs 731.90 went to Zebra Lanterns from a/c XX8642";
  const message = only(
    readSet(
      "paisaparse-hard",
      paisa("hard-en-900", text, {
        direction: "debit",
        amount: 731.9,
        currency: "INR",
        merchant: "Zebra Lanterns",
        account_last4: "8642",
      }),
    ),
  );
  const reading: Reading = {
    direction: "debit",
    amountPaise: 73190,
    accountTail: "8642",
    counterparty: "Zebra Lanterns from",
    offered: ["direction", "amountPaise", "accountTail", "counterparty"],
    note: text,
  };
  const outcome = outcomeOf(message, { tool: "naive", withSender: false, reading });

  test("only the ID, the tool and the results are written", () => {
    expect(JSON.parse(outcomesFile([outcome]))).toEqual({
      id: "hard-en-900",
      tool: "naive",
      withSender: false,
      label: "guide",
      failed: false,
      right: false,
      fields: {
        direction: "right",
        amountPaise: "right",
        accountTail: "right",
        counterparty: "wrong",
      },
    });
    const failed = { ...reading, failed: `threw ${text}` };
    const file = outcomesFile([
      outcome,
      outcomeOf(message, { tool: "naive", withSender: true, reading: failed }),
    ]);
    for (const part of ["731", "Zebra", "Lanterns", "8642", "went"])
      expect(file).not.toContain(part);
  });

  test("a tool can be compared with the published label as well", () => {
    const row = corpusRow("a-001", "Rs 12 to teatest1234@ybl. Ref 5", { merchant: "teatest1234" });
    const run = { tool: "naive", withSender: true, reading: { ...reading, amountPaise: 1200 } };
    const short = { ...run, reading: { ...run.reading, counterparty: "teatest1234" } };
    const paid = only(corpus(row));
    expect(outcomeOf(paid, short)).toMatchObject({
      label: "guide",
      fields: { counterparty: "wrong" },
    });
    expect(outcomeOf(paid, { ...short, label: "published" })).toMatchObject({
      label: "published",
      fields: { counterparty: "right" },
    });
  });

  test("anything else is dropped or refused", () => {
    const file = outcomesFile([{ ...outcome, text } as typeof outcome]);
    expect(file).not.toContain("Zebra");
    for (const bad of [
      { ...outcome, id: text },
      { ...outcome, tool: text },
      { ...outcome, label: text as "guide" },
      { ...outcome, right: text as unknown as boolean },
      { ...outcome, fields: { direction: text as "right" } },
      { ...outcome, fields: { [text]: "right" } as typeof outcome.fields },
    ]) {
      expect(() => outcomesFile([bad])).toThrow("an outcome may hold");
    }
  });

  test("for scam messages the one figure is how many were read as a payment", () => {
    const scam = only(
      readSet("scam-text", `${SCAM_HEAD}00000000000a,Pay now,scam,scam,lottery,en,x,lottery,keep`),
    );
    const said = (direction: Reading["direction"]) =>
      outcomeOf(scam, { tool: "naive", withSender: false, reading: { ...reading, direction } });
    expect(said("debit").fields).toEqual({ direction: "invented" });
    expect(readAsPayment([said("debit"), said("none"), said("credit"), said("none")])).toEqual({
      messages: 4,
      asPayment: 2,
    });
  });
});

test("the overlap counts on a small example", () => {
  const row = (id: string, template_id: string, bank: string, sms: string, amount?: string) => ({
    id,
    template_id,
    bank,
    split_key: `${bank}|${template_id}|${id}`,
    task: "sms",
    sms,
    gold: amount === undefined ? null : { amount },
  });
  const train = [
    row("a", "paid", "A", "Rs 5 paid", "5"),
    { ...row("b", "chat", "A", "x"), task: "chat" },
    row("i", "greeting", "A", "A says hello"),
  ];
  const testRows = [
    row("c", "paid", "B", "Rs 5 paid", "5"),
    { ...row("x", "paid", "A", "Rs 5 paid", "5"), task: "chat" },
    row("d", "paid", "B", "Bal INR 9 after ₹7 paid", "7.00"),
    row("e", "chat", "B", "USD 5 paid", "5"),
    row("f", "paid", "A", "Rs 6,000.00 paid"),
    row("h", "new", "B", "B says hello"),
    row("g", "new", "B", "Rupees 5 paid", "5"),
  ];
  expect(countOverlap(train, testRows)).toEqual({
    trainMessages: 2,
    testMessages: 6,
    testMessagesWithTemplateInTrain: 3,
    testTemplates: 3,
    testTemplatesInTrain: 1,
    testMessagesWithBankAndTemplateInTrain: 1,
    pairsOfBankAndTemplateInBoth: 1,
    testMessagesWithSplitKeyInTrain: 0,
    testMessagesWithSameTextInTrain: 1,
    testMessagesWithSameWordingInTrain: 2,
    testMessagesWithSameWordingButForBanksInTrain: 3,
    testMessagesWithAmount: 4,
    testMessagesWithRupeeAmount: 2,
    testMessagesWithRupeesSpelledOut: 1,
    rupeeAmountsFoundByOneRegex: 1,
  });
});

const pages = {
  sets: readFileSync(new URL("../docs/outside-sets.md", import.meta.url), "utf8"),
};
const cells = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());
const rowOf = (start: string) => {
  const line = pages.sets.split("\n").find((item) => cells(item)[0] === start);
  if (line === undefined) throw new Error(`the page has no row "${start}"`);
  return cells(line);
};

describe("the page and the committed counts", () => {
  test.each(SET_NAMES)("%s: the page gives the committed counts", (name) => {
    const { rows, leftOut, messages, payments, roots } = summary[name];
    const out = Object.values(leftOut).flat().length;
    expect(rows).toBe(messages + out);
    expect(rowOf(`\`${name}\``).slice(1)).toEqual(
      [rows, out, messages, payments, roots.byWordingAlone, roots.all, roots.payments].map(String),
    );
  });

  test.each(SET_NAMES)("%s: the table of roots gives the committed counts", (name) => {
    const { all, payments, ifHalfWereEnough } = summary[name].roots;
    const table = pages.sets.split("\n").filter((line) => cells(line)[0] === `\`${name}\``);
    expect(table).toHaveLength(2);
    expect(cells(table[1] ?? "").slice(1)).toEqual(
      [all, payments, ifHalfWereEnough.all, ifHalfWereEnough.payments].map(String),
    );
  });

  test("the page gives the committed counts of the payment corpus", () => {
    const { changes, informedBy, leftOut } = summary["payment-corpus"];
    const last = (start: string) => Number(rowOf(start).at(-1));
    expect(last("omoi-sms-parser")).toBe(informedBy.omoi);
    expect(last("PennyWise")).toBe(informedBy.pennywise);
    expect(last("transaction-sms-parser")).toBe(informedBy["transaction-sms-parser"]);
    expect(last('The part of a payment ID before the "@"')).toBe(
      changes["whole-payment-id"].length,
    );
    expect(last('The employer\'s name with the word "salary"')).toBe(changes["name-inside"].length);
    expect(rowOf("`reversal`, for a reversal that has reached the account").at(-1)).toBe(
      String(changes["reversal-is-credit"].length),
    );
    const sum = (lines: string[]) =>
      lines.reduce((total, line) => total + Number(cells(line).at(-1)), 0);
    const nobody = pages.sets.split("\n").filter((line) => cells(line)[1] === "Nobody");
    expect(sum(nobody)).toBe(changes["not-a-name"].length);
    expect(pages.sets).toContain(`In ${changes["line-breaks"].length} rows a line break`);
    const [, after = ""] = pages.sets.split("**Payment corpus, left out:**");
    const reasons = after.split("**Payment corpus, kept")[0]?.split("\n") ?? [];
    expect(sum(reasons.filter((line) => /\| \d+ +\|$/.test(line)))).toBe(
      Object.values(leftOut).flat().length,
    );
  });

  test("the page gives the counts of the overlap", () => {
    for (const count of Object.values(overlapAudit.counts)) {
      expect(pages.sets).toContain(count.toLocaleString("en-US"));
    }
  });

  test("every outside file is pinned by its hash", () => {
    for (const name of SET_NAMES) {
      const { source, file } = SETS[name];
      const files = lock.sources.flatMap((item) =>
        item.name === source && "files" in item ? (item.files ?? []) : [],
      );
      expect(files.find(({ path }) => path === file)?.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});

/** These need the downloads, which CI doesn't have. There they show as skipped. */
describe.each(SET_NAMES)(
  "%s as published (needs `npm run outside-sets`)",
  { timeout: 60_000 },
  (name) => {
    const { path } = cachedFile(SETS[name].source, SETS[name].file);
    const downloaded = existsSync(path);

    test.skipIf(!downloaded)("gives the committed counts", () => {
      // Compared as text, so that a difference shows counts and IDs only.
      expect(JSON.stringify(summarise(loadSet(name)))).toBe(JSON.stringify(summary[name]));
    });

    test.skipIf(!downloaded)("every label can be scored, and stands in its text", () => {
      const messages = loadExternal(name);
      expect(new Set(messages.map(({ id }) => id)).size).toBe(messages.length);
      const wrong = messages.filter(({ gold, text }) => {
        const nothing: Reading = {
          direction: "none",
          amountPaise: null,
          accountTail: null,
          counterparty: null,
          offered: [],
        };
        scoreMessage(gold, nothing);
        const inText = (value: string) => text.toLowerCase().includes(value.toLowerCase());
        return ![...gold.counterparty, ...gold.accountTail].every(inText);
      });
      expect(wrong.map(({ id }) => id)).toEqual([]);
      const rows = intervalRows(
        messages.map((message) => ({ message, value: 1 })),
        "root",
      );
      expect(clusterInterval(rows, { resamples: 100 }).high).toBe(1);
    });

    test.skipIf(!downloaded)("no template or group of variants is split over several roots", () => {
      const { messages } = loadSet(name);
      const kindOf = (direction: string) => (direction === "none" ? "other" : "payment");
      const roots = new Map<string, Set<string>>();
      for (const { family, root, gold } of messages) {
        const key = `${family} ${kindOf(gold.direction)}`;
        roots.set(key, (roots.get(key) ?? new Set()).add(root));
      }
      expect([...roots].filter(([, found]) => found.size > 1).map(([family]) => family)).toEqual(
        [],
      );
      // Even before messages that say the same are joined, no template and no group of variants is split.
      const byWording = groupByWording(toGroup(name, messages));
      const groups = new Map<string, Set<number>>();
      messages.forEach(({ family }, i) => {
        groups.set(family, (groups.get(family) ?? new Set()).add(byWording[i] ?? -1));
      });
      const split = [...groups.values()].filter(({ size }) => size > 1).length;
      // Scams of one kind differ in wording. That is why the second step joins them.
      if (name !== "scam-text") expect(split).toBe(0);
      // The second step only joins: messages with one wording never end up in two roots of one kind.
      const rootOf = new Map<string, Set<string>>();
      messages.forEach(({ root, gold }, i) => {
        const key = `${byWording[i]} ${kindOf(gold.direction)}`;
        rootOf.set(key, (rootOf.get(key) ?? new Set()).add(root));
      });
      expect([...rootOf.values()].filter(({ size }) => size > 1)).toHaveLength(0);
    });

    test.skipIf(!downloaded || name !== "paisaparse-hard")("has every ID of the list", () => {
      const { messages, leftOut } = loadSet(name);
      const known = new Set([...messages, ...leftOut].map(({ id }) => id));
      expect(HARD.flat().filter((id) => !known.has(`hard-${id}`))).toEqual([]);
    });
  },
);

const trainFile = cachedFile("FinnAI SLM Data v4", "train.jsonl").path;
test.skipIf(!existsSync(trainFile))(
  "the audit gives the committed counts",
  { timeout: 60_000 },
  () => {
    expect(auditFrom()).toEqual(overlapAudit);
  },
);

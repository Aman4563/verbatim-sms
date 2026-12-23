import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import summary from "../data/outside-sets.json" with { type: "json" };
import overlapAudit from "../data/overlap-audit.json" with { type: "json" };
import lock from "../data/sources.lock.json" with { type: "json" };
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
} from "../src/external/load.ts";
import { HARD } from "../src/external/meaning.ts";
import { outcomeOf, outcomesFile, readAsPayment } from "../src/external/outcomes.ts";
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
    amount: 1447.56,
    currency: "INR",
    merchant: "Tea Corner",
    account_last4: "107",
  };

  test("a payment keeps its four fields", () => {
    const text = "Rs 1,447.56 went to Tea Corner from a/c XX107";
    const message = only(readSet("paisaparse-hard", paisa("hard-en-900", text, debit)));
    expect(message).toMatchObject({
      id: "hard-en-900",
      split: "paisaparse-hard",
      lang: "en",
      text,
      sender: "",
      gold: {
        direction: "debit",
        amountPaise: 144756,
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
    const message = only(corpus(corpusRow("a-001", "Hi", {}, { sender_header: "UNKNOWN_PHONE" })));
    expect(message.sender).toBe("");
    expect(toolInput(message).sender).toBeNull();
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

  test("translations share a root, although no word is the same", () => {
    const [a, b, c] = roots("paisaparse-warning", [
      ["warn-en-003", "Keep your code secret"],
      ["warn-hi-003", "अपना कोड छिपाकर रखें"],
      ["warn-hi-004", "कल शाखा बंद रहेगी"],
    ]);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  test("no ID is in two groups of the list of translations, and every group joins some", () => {
    const ids = HARD.flat();
    expect(new Set(ids).size).toBe(ids.length);
    for (const group of HARD) expect(group.length).toBeGreaterThan(1);
  });

  test("scams of one kind and language share a root, and others don't", () => {
    const rows = [
      "00000000000a,Pay the fee for your prize now,scam,scam,lottery,en,x,lottery,keep",
      "00000000000b,Big win! Call us,scam,scam,lottery,en,x,lottery,keep",
      "00000000000c,Your parcel waits at the border,scam,scam,courier_customs,en,x,y,keep",
      "00000000000d,Aapki lottery lagi hai,scam,scam,lottery,hinglish,x,lottery,keep",
    ];
    const { messages } = readSet("scam-text", `${SCAM_HEAD}${rows.join("\n")}\n`);
    const [a, b, c, d] = messages.map(({ root }) => root);
    expect(b).toBe(a);
    expect(new Set([a, c, d]).size).toBe(3);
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

  test("anything else is dropped or refused", () => {
    const file = outcomesFile([{ ...outcome, text } as typeof outcome]);
    expect(file).not.toContain("Zebra");
    for (const bad of [
      { ...outcome, id: text },
      { ...outcome, tool: text },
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
    split_key: `${bank}|${template_id}`,
    task: "sms",
    sms,
    gold: amount === undefined ? null : { amount },
  });
  const train = [
    row("a", "paid", "A", "Rs 5 paid", "5"),
    { ...row("b", "chat", "A", "x"), task: "chat" },
  ];
  const testRows = [
    row("c", "paid", "B", "Rs 5 paid", "5"),
    row("d", "paid", "B", "Bal INR 9 after ₹7 paid", "7.00"),
    row("e", "chat", "B", "USD 5 paid", "5"),
    row("f", "new", "B", "Hello"),
    row("g", "new", "B", "Rupees 5 paid", "5"),
  ];
  expect(countOverlap(train, testRows)).toEqual({
    trainMessages: 1,
    testMessages: 5,
    testMessagesWithTemplateInTrain: 2,
    testTemplates: 3,
    testTemplatesInTrain: 1,
    testMessagesWithSplitKeyInTrain: 0,
    testMessagesWithSameTextInTrain: 1,
    testMessagesWithSameWordingInTrain: 1,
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
    expect(last('The part of a payment ID before the "@"')).toBe(changes["whole-payment-id"]);
    expect(last('The employer\'s name with the word "salary"')).toBe(changes["name-inside"]);
    expect(rowOf("`reversal`, for a reversal that has reached the account").at(-1)).toBe(
      String(changes["reversal-is-credit"]),
    );
    const sum = (lines: string[]) =>
      lines.reduce((total, line) => total + Number(cells(line).at(-1)), 0);
    const nobody = pages.sets.split("\n").filter((line) => cells(line)[1] === "Nobody");
    expect(sum(nobody)).toBe(changes["not-a-name"]);
    expect(pages.sets).toContain(`In ${changes["line-breaks"]} rows a line break`);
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
      // Before the translations are joined, the limit of 60% alone splits 2 of 84 templates, and no variants.
      const byWording = groupByWording(messages.map(({ text }) => text));
      const groups = new Map<string, Set<number>>();
      messages.forEach(({ family }, i) => {
        groups.set(family, (groups.get(family) ?? new Set()).add(byWording[i] ?? -1));
      });
      const split = [...groups.values()].filter(({ size }) => size > 1).length;
      // Scams of one kind differ in wording. That is why the second step joins them.
      if (name !== "scam-text") expect(split).toBe(name === "paisaparse-test" ? 2 : 0);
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

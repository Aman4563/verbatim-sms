/** Labels in plain words, the places that a label can point at, and fixes. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { draftOf, fixFrom, sameLabel } from "../src/check/fix.ts";
import { accountsIn, amountsIn, changesFrom, wordsIn } from "../src/check/places.ts";
import {
  assertReasons,
  DIRECTION_OF,
  inWords,
  marksOf,
  NO_NAME,
  NOT_A_PAYMENT,
} from "../src/check/words.ts";
import type { Message, Span } from "../src/core/types.ts";
import { build, DEV_SEED, fill } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const messages = build(DEV_FAMILIES, DEV_SEED);
const get = (id: string): Message => {
  const message = messages.find((item) => item.id === id);
  if (message === undefined) throw new Error(`no message ${id}`);
  return message;
};
const said = ({ gold, kind }: Message) =>
  inWords(gold, kind)
    .parts.map(({ text }) => text)
    .join("");
const place = (text: string, part: string): Span => {
  const start = text.indexOf(part);
  if (start < 0) throw new Error(`"${part}" is not in the text`);
  return { start, end: start + part.length };
};

describe("a label in plain words", () => {
  test.each([
    ["en-upi-terse-1", "Rs 493 left account or card ending 5261, paid to ANNAPURNA TIFFIN CENTRE"],
    ["en-upi-qr-1", "Rs 2,903.50 left account or card ending 13, paid to zeptotest1895@okicici"],
    ["en-salary-1", "Rs 1,14,710 arrived in account or card ending 6951, from Bluepeak Logistics"],
    ["en-autopay-done-1", "Rs 599 left the account or card (no number shown), paid to Spotify"],
    ["en-upi-trf-vpa-1", "Rs 429.50 left account or card ending 5112, paid to SHREE GANESH KIRANA"],
    ["en-atm-1", "Rs 5,000 left account or card ending 2423, no name given"],
    ["en-otp-card-1", "Not a payment"],
  ])("%s", (id, sentence) => {
    expect(said(get(id))).toBe(sentence);
  });

  test("other accepted answers are listed", () => {
    expect(inWords(get("en-upi-lines-1").gold, "upi").also).toEqual(["lobotest5477@okaxis"]);
    expect(inWords(get("en-debit-card-pos-1").gold, "card").also).toEqual([
      "account or card ending 4434",
    ]);
    expect(inWords(get("hi-upi-sent-1").gold, "upi").also).toEqual([]);
  });

  test("every message without a payment or a name has its reason, and a new kind is refused", () => {
    expect(() => assertReasons(messages)).not.toThrow();
    expect(() => assertReasons([{ ...get("en-otp-card-1"), kind: "new" }])).toThrow("new");
  });

  test("the reasons are the guide's own words", () => {
    const guide = readFileSync(new URL("../docs/LABEL_GUIDE.md", import.meta.url), "utf8");
    for (const reason of Object.values(NOT_A_PAYMENT)) expect(guide).toContain(reason);
    for (const reason of Object.values(NO_NAME)) expect(guide).toContain(reason.split(":")[0]);
  });

  test("marks never overlap, and stand where the values are", () => {
    for (const { gold } of messages) {
      const marks = marksOf(gold);
      expect(marks).toHaveLength(Object.values(gold.spans).flat().length);
      marks.slice(1).forEach((mark, i) => {
        expect(mark.start).toBeGreaterThanOrEqual(marks[i]?.end ?? 0);
      });
    }
  });
});

describe("what changed since the last message", () => {
  test("only the words that differ are marked", () => {
    const text = "Paid Rs 20 to Asha, ref 12";
    const changes = changesFrom("Paid Rs 10 to Asha, ref 11", text);
    expect(changes.map(({ start, end }) => text.slice(start, end))).toEqual(["20", "12"]);
    expect(changesFrom(text, text)).toEqual([]);
  });

  test("every value that differs is marked, in every family", () => {
    for (const [i, { text, family, gold }] of messages.entries()) {
      const before = messages[i - 1];
      if (before?.family !== family) continue;
      const changes = changesFrom(before.text, text);
      for (const { start, end } of gold.spans.amountPaise ?? []) {
        if (before.gold.amountPaise === gold.amountPaise) continue;
        expect(changes.some((c) => c.start <= start && c.end >= end)).toBe(true);
      }
    }
  });
});

test("dates, times and amounts are not offered as accounts", () => {
  const text = "A/c XX5422, 31/03/2026 14:52 Rs 1,200.50 card 9181234 xx77.";
  expect(accountsIn(text).map(({ start, end }) => text.slice(start, end))).toEqual([
    "5422",
    "1234",
    "77",
  ]);
});

describe("fixing a label", () => {
  test("every value of every label can be picked in the text and reads back the same", () => {
    for (const message of messages) {
      const { text, gold } = message;
      const has = (choices: Span[], { start, end }: Span) =>
        choices.some((c) => c.start === start && c.end === end);
      const draft = draftOf(gold, text);
      if (draft.amount) expect(has(amountsIn(text), draft.amount)).toBe(true);
      for (const account of draft.accounts) expect(has(accountsIn(text), account)).toBe(true);
      for (const name of draft.names) {
        expect(wordsIn(text).some(({ start }) => start === name.start)).toBe(true);
        expect(wordsIn(text).some(({ end }) => end === name.end)).toBe(true);
      }
      // Seen from a wrong label, the right one is accepted as it is.
      const wrong = { ...gold, amountPaise: 1, direction: "credit" as const };
      const fix = fixFrom(
        message,
        gold.direction === "none" ? wrong : { ...gold, amountPaise: 1 },
        draft,
      );
      expect(fix.problem, message.id).toBeNull();
      expect(sameLabel(fix.gold, gold), message.id).toBe(true);
    }
  });

  const refusal = (id: string, change: (text: string) => object) => {
    const message = get(id);
    const draft = { ...draftOf(message.gold, message.text), ...change(message.text) };
    return fixFrom(message, message.gold, draft).problem;
  };

  test.each<[string, string, (text: string) => object, RegExp]>([
    ["nothing changed", "en-upi-terse-1", () => ({}), /as it was/],
    ["no amount", "en-upi-terse-1", () => ({ amount: null }), /needs its amount/],
    ["half a number", "en-upi-terse-1", (t) => ({ amount: place(t, "49") }), /whole number/],
    ["too few digits", "en-upi-terse-1", (t) => ({ accounts: [place(t, "261")] }), /last digits/],
    ["half a word", "en-upi-terse-1", (t) => ({ names: [place(t, "ANNA")] }), /whole words/],
    [
      "only digits as a name",
      "en-upi-terse-1",
      (t) => ({ names: [place(t, "5261")] }),
      /letters|whole/,
    ],
    [
      "the bank's own string",
      "en-upi-string-1",
      (t) => ({ names: [place(t, "UPI/DR/606272545891/DMART")] }),
      /bank's own string/,
    ],
    [
      "the place of an ATM",
      "en-atm-1",
      (t) => ({ names: [place(t, "Jayanagar")] }),
      /no name here/,
    ],
    [
      "a payment in a message with a login code",
      "en-otp-card-1",
      (t) => ({ direction: "debit", amount: place(t, "12,253.00") }),
      /not a payment/,
    ],
    ["a refund as money out", "en-refund-card-1", () => ({ direction: "debit" }), /money in/],
  ])("refuses %s", (_, id, change, reason) => {
    expect(refusal(id, change)).toMatch(reason);
  });

  test("the label as it was is recognised before any rule is", () => {
    const message = get("en-atm-1");
    // A label that breaks a rule itself, as a slip in the builder could make one.
    const odd = {
      ...message.gold,
      counterparty: ["Jayanagar"],
      spans: { ...message.gold.spans, counterparty: [place(message.text, "Jayanagar")] },
    };
    expect(fixFrom(message, odd, draftOf(odd, message.text)).problem).toMatch(/as it was/);
  });

  test.each<[string, string, string, RegExp]>([
    ["a balance", "en-debit-card-pos-1", "45,695.85", /balance or a limit/],
    ["a limit", "en-credit-card-1", "18,410.46", /balance or a limit/],
    ["a number without a currency sign", "en-atm-terse-1", "968459", /currency sign/],
  ])("warns about %s as the amount", (_, id, amount, warning) => {
    const message = get(id);
    const fix = fixFrom(message, message.gold, {
      ...draftOf(message.gold, message.text),
      amount: place(message.text, amount),
    });
    expect(fix.problem).toBeNull();
    expect(fix.warning).toMatch(warning);
  });

  test("warns about every balance and limit", () => {
    let tried = 0;
    for (const family of DEV_FAMILIES) {
      const { message, slots } = fill(family, DEV_SEED, 0);
      const slot = slots.find(({ name }) => name === "balance" || name === "available");
      if (slot === undefined || message.gold.direction === "none") continue;
      tried += 1;
      const { start, end } = slot;
      const draft = { ...draftOf(message.gold, message.text), amount: { start, end } };
      const { warning } = fixFrom(message, message.gold, draft);
      expect(warning, message.text).toMatch(/balance or a limit/);
    }
    expect(tried).toBeGreaterThan(15);
  });

  test("an amount that stays brings no warning, whatever stands beside it", () => {
    for (const id of ["en-nach-emi-1", "en-upi-qr-1"]) {
      const { gold, text, ...rest } = get(id);
      const draft = { ...draftOf(gold, text), names: [] };
      expect(fixFrom({ ...rest, gold, text }, gold, draft).warning).toBeNull();
    }
  });

  test("the right amount brings a warning only where the message has no currency sign", () => {
    const warned = messages.filter((message) => {
      const draft = draftOf(message.gold, message.text);
      return (
        message.gold.direction !== "none" &&
        fixFrom(message, { ...message.gold, amountPaise: 1 }, draft).warning !== null
      );
    });
    expect([...new Set(warned.map(({ family }) => family))].sort()).toEqual([
      "en-nach-emi",
      "en-upi-qr",
    ]);
  });

  test("a brand's Latin name stays while its Hindi name does", () => {
    const message = messages.find(
      ({ gold }) =>
        gold.counterparty.some((form) => /\p{Script=Devanagari}/u.test(form)) &&
        gold.counterparty.length > (gold.spans.counterparty?.length ?? 0),
    );
    if (message === undefined) throw new Error("no such brand");
    const draft = draftOf(message.gold, message.text);
    const flipped = fixFrom(message, { ...message.gold, amountPaise: 1 }, draft);
    expect(flipped.gold.counterparty).toEqual(message.gold.counterparty);
    expect(fixFrom(message, message.gold, { ...draft, names: [] }).gold.counterparty).toEqual([]);
  });

  test("if there is no payment, every other field is emptied", () => {
    const message = get("en-upi-terse-1");
    const fix = fixFrom(message, message.gold, {
      ...draftOf(message.gold, message.text),
      direction: "none",
    });
    expect(fix).toMatchObject({
      problem: null,
      gold: { amountPaise: null, accountTail: [], counterparty: [], spans: {} },
    });
  });

  test("each kind with a fixed direction agrees with the labels", () => {
    for (const { kind, gold } of messages) {
      const rule = DIRECTION_OF[kind];
      if (rule !== undefined) expect(gold.direction).toBe(rule.direction);
    }
  });
});

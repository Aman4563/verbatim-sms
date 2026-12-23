import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { intervalRows } from "../src/core/bootstrap.ts";
import { accountDigits, toPaise } from "../src/core/normalise.ts";
import { isScored, scoreMessage } from "../src/core/score.ts";
import {
  assertRootsApart,
  build,
  DEV_SEED,
  type Family,
  fill,
  PER_FAMILY,
  toJsonl,
} from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { credit, debit, nothing, type Slot } from "../src/messages/slots.ts";
import { type Named, SHOPS } from "../src/messages/values.ts";

const messages = build(DEV_FAMILIES, DEV_SEED);
/** Every accepted Latin form of a shop, with its name in Hindi letters. */
const BRANDS = new Map<string, string>(
  Object.values(SHOPS)
    .flatMap((group): Named[] => [...group.shops])
    .flatMap(({ name, hi = "", also = [] }) =>
      [name, ...also].map((form): [string, string] => [form, hi.normalize("NFC")]),
    ),
);
const count = <T>(items: T[], test: (item: T) => boolean) => items.filter(test).length;

const example: Family = {
  id: "example",
  root: "example",
  split: "dev",
  lang: "en",
  kind: "upi",
  banks: ["HDFC Bank", "Canara Bank"],
  money: "food",
  template: "Paid Rs {amount} to {shop} from {bank} a/c {acct.4}",
  gold: debit,
};

describe("rebuild is identical", () => {
  test("twice from the same seed, and as the file in the repository", () => {
    const text = toJsonl(messages);
    expect(toJsonl(build(DEV_FAMILIES, DEV_SEED))).toBe(text);
    expect(readFileSync(new URL("../data/dev.jsonl", import.meta.url), "utf8")).toBe(text);
  });

  test("another seed gives other values in the same wording", () => {
    const [a, b] = [build([example], 1), build([example], 2)];
    expect(a[0]?.text).not.toBe(b[0]?.text);
    expect(b[0]?.text).toMatch(/^Paid Rs .+ to .+ from .+ a\/c \d{4}$/);
  });

  test("a family's messages don't depend on the other families", () => {
    const family = DEV_FAMILIES[7] as Family;
    expect(build([family], DEV_SEED)).toEqual(messages.filter((m) => m.family === family.id));
  });

  test("each row says how it was made", () => {
    for (const { origin } of messages) expect(origin).toBe(`generator 5, seed ${DEV_SEED}`);
  });
});

describe("labels sit in the text", () => {
  test.each(messages)("$id", ({ text, gold }) => {
    const at = (field: keyof typeof gold.spans) =>
      (gold.spans[field] ?? []).map(({ start, end }) => text.slice(start, end));
    if (gold.direction === "none") {
      expect(gold).toEqual(nothing([]));
      return;
    }
    expect(at("direction").length).toBeGreaterThan(0);
    expect(at("amountPaise").map(toPaise)).toEqual([gold.amountPaise]);
    expect(new Set(at("accountTail").map((part) => accountDigits(part)))).toEqual(
      new Set(gold.accountTail),
    );
    // A brand in Hindi letters may also be given by its own Latin name, which isn't in the text.
    const written = new Set(at("counterparty"));
    expect(gold.counterparty.filter((form) => written.has(form))).toEqual([...written]);
    for (const form of gold.counterparty.filter((form) => !written.has(form))) {
      expect(BRANDS.get(form.normalize("NFC"))).toBe([...written][0]);
    }
    // The digits of the account aren't cut out of a longer number.
    for (const { start, end } of gold.spans.accountTail ?? []) {
      expect(text.slice(start - 1, start) + text.slice(end, end + 1)).not.toMatch(/\p{Nd}/u);
    }
  });

  test("a few payments leave out the account or the name, as real alerts do", () => {
    const without = (field: "accountTail" | "counterparty") =>
      DEV_FAMILIES.filter(({ id }) => {
        const gold = messages.find((message) => message.family === id)?.gold;
        return gold?.direction !== "none" && gold?.[field].length === 0;
      }).map(({ id }) => id);
    expect(without("accountTail").length).toBeGreaterThanOrEqual(2);
    expect(without("accountTail").length).toBeLessThanOrEqual(4);
    expect(without("counterparty").length).toBeGreaterThanOrEqual(5);
  });

  test("a perfect reading of each message is right", () => {
    for (const { gold } of messages) {
      const reading = {
        direction: gold.direction,
        amountPaise: gold.amountPaise,
        accountTail: gold.accountTail[0] ?? null,
        counterparty: gold.counterparty[0] ?? null,
        offered: ["direction", "amountPaise", "accountTail", "counterparty"] as const,
      };
      expect(scoreMessage(gold, { ...reading, offered: [...reading.offered] }).coreExact).toBe(
        true,
      );
    }
  });

  test("spans come from the slots, even if a value also stands elsewhere", () => {
    const [message] = build(
      [{ ...example, template: "Swiggy Zomato {shop} {amount} {acct.4}" }],
      1,
    );
    const [span] = message?.gold.spans.counterparty ?? [];
    expect(span?.start).toBe("Swiggy Zomato ".length);
  });

  /** Sums of money that a message quotes but that nobody paid. */
  const TRAPS = "available,balance,charge,limit,low,minimum,oldLimit,part".split(",");

  test("no balance, limit, minimum, or charge still to come is accepted as the amount", () => {
    const seen = new Set<string>();
    for (const family of DEV_FAMILIES) {
      for (let i = 0; i < PER_FAMILY; i += 1) {
        const { message, slots } = fill(family, DEV_SEED, i);
        for (const trap of slots.filter(({ name }) => TRAPS.includes(name))) {
          seen.add(trap.name);
          const { gold } = message;
          const inTrap = (gold.spans.amountPaise ?? []).filter(
            ({ start, end }) => start < trap.end && end > trap.start,
          );
          expect(inTrap, message.id).toEqual([]);
          // A tool that takes it for the payment, and has all the rest right.
          const { coreExact } = scoreMessage(gold, {
            direction: gold.direction === "none" ? "debit" : gold.direction,
            amountPaise: Number(trap.value),
            accountTail: gold.accountTail[0] ?? null,
            counterparty: gold.counterparty[0] ?? null,
            offered: ["direction", "amountPaise", "accountTail", "counterparty"],
          });
          expect(coreExact, `${message.id}: ${trap.name}`).toBe(false);
        }
      }
    }
    expect([...seen].sort()).toEqual(TRAPS);
  });

  test("a misspelt slot stops the build", () => {
    expect(() => build([{ ...example, template: "Paid {amuont}" }], 1)).toThrow("amuont");
    expect(() => build([{ ...example, template: "Paid {amount|roman}" }], 1)).toThrow("roman");
  });
});

describe("values for bank notices", () => {
  const make = (over: Partial<Family>) =>
    Array.from({ length: 40 }, (_, i) => fill({ ...example, ...over }, 1, i));
  const paise = (slots: Slot[], name: string) =>
    Number(slots.find((slot) => slot.name === name)?.value);

  test("a card has at least the payment left after its bill was paid", () => {
    const template = "Got {amount}, limit {available}, card {card.4}";
    for (const { slots } of make({ template, money: "cardBill", gold: credit })) {
      expect(paise(slots, "available")).toBeGreaterThanOrEqual(paise(slots, "amount"));
    }
  });

  test("a charge is a round fee with 18% tax, taken early in a quarter", () => {
    const rows = make({ template: "Charge {amount}", money: "charge", days: "quarter-start" });
    for (const { message, slots } of rows) {
      const fee = paise(slots, "amount") / 1.18;
      expect(Math.abs(fee - Math.round(fee))).toBeLessThan(1e-6);
      expect(Math.round(fee) % 50).toBe(0);
      expect(message.receivedOn).toMatch(/^2026-(?:01|04|07|10)-(?:0\d|10)$/);
    }
    expect(new Set(rows.map(({ slots }) => paise(slots, "amount"))).size).toBe(5);
  });

  test("a low balance is below the minimum, and only such a message has one", () => {
    const template = "Need {minimum}, have {low}, or pay {charge}";
    for (const { slots } of make({ template, money: "minBalance", gold: nothing })) {
      expect(paise(slots, "low")).toBeLessThan(paise(slots, "minimum"));
      expect([11_800, 17_700, 29_500, 59_000]).toContain(paise(slots, "charge"));
    }
    expect(() => build([{ ...example, template }], 1)).toThrow("minimum");
  });
});

describe("names in Hindi letters", () => {
  const [shop] = build([{ ...example, template: "{shop.hi} {amount} {acct.4}" }], 1);
  const [person] = build([{ ...example, template: "{person.hi} {amount} {acct.4}" }], 1);

  test("a brand counts as written and by its own Latin names", () => {
    const { counterparty = [], spans } = shop?.gold ?? {};
    const [written, ...latin] = counterparty;
    expect(latin.length).toBeGreaterThan(0);
    const all = [...BRANDS].filter(([, hi]) => hi === written).map(([form]) => form);
    expect(latin).toEqual(all);
    expect(spans?.counterparty).toHaveLength(1);
  });

  test("the forms that the guide's rule gives, set apart from the code", () => {
    const forms = messages
      .filter(({ lang, gold }) => lang === "hi" && gold.counterparty.length > 1)
      .map(({ gold }) => gold.counterparty.slice(1).join(" / "));
    expect(forms).toEqual([
      "Anand Medical and General",
      "Trends",
      "More Supermarket / More",
      "Indian Oil / IndianOil",
      "Highway Star Fuels",
      "BESCOM",
      "MSEDCL",
      "Jio Fiber / JioFiber",
      "Airtel Postpaid / Airtel",
      "Indane Gas / Indane",
    ]);
  });

  test("a person counts only as written", () => {
    expect(person?.gold.counterparty).toEqual([person?.text.split(/ \d/)[0]]);
  });

  test("a Latin name in the text gets no Hindi form", () => {
    expect(build([example], 1)[0]?.gold.counterparty).toHaveLength(1);
  });
});

describe("roots", () => {
  test("families that a reader found alike share a root", () => {
    const rootOf = (id: string) => DEV_FAMILIES.find((family) => family.id === id)?.root;
    for (const alike of [
      ["en-upi-qr", "hg-upi-sent", "hi-upi-sent"],
      ["en-autopay-done", "hg-autopay-done", "hg-bill-paid", "hi-bill-autopay"],
      ["en-credit-card", "hg-credit-card", "hi-debit-card", "en-card-spent-limit"],
      ["en-upi-qr", "en-upi-party-credited", "hg-upi-payment-debit"],
      ["en-upi-received", "hg-upi-received", "hg-upi-credit-mile"],
      ["en-upi-received-terse", "en-upi-credit-vpa"],
    ]) {
      expect(new Set(alike.map(rootOf)).size, alike.join()).toBe(1);
    }
  });

  test("a root is named in one way only", () => {
    expect(() => assertRootsApart([{ ...example, root: "Example" }])).toThrow("lowercase");
  });

  test("a root holds only payments or only other messages, and reaches the message", () => {
    const rows = intervalRows(
      messages.map((message) => ({ message, value: 1 })),
      "root",
    );
    const roots = new Set(DEV_FAMILIES.map(({ root }) => root)).size;
    expect(new Set(rows.map((row) => `${row.cluster}/${row.stratum}`)).size).toBe(roots);
    expect(new Set(rows.map((row) => row.cluster)).size).toBe(roots);
  });

  test("a root in two splits is refused", () => {
    expect(() => assertRootsApart(DEV_FAMILIES)).not.toThrow();
    const other: Family = { ...example, id: "other", split: "sealed" };
    expect(() => assertRootsApart([example, other])).toThrow('root "example"');
    expect(() => build([example, other], 1)).toThrow('root "example"');
  });
});

describe("split sizes", () => {
  test("families of 5, with both types in each language", () => {
    expect(new Set(DEV_FAMILIES.map((family) => family.id)).size).toBe(DEV_FAMILIES.length);
    expect(new Set(messages.map((message) => message.id)).size).toBe(messages.length);
    for (const { id } of DEV_FAMILIES) {
      expect(count(messages, (m) => m.family === id)).toBe(PER_FAMILY);
    }
    for (const lang of ["en", "hinglish", "hi"]) {
      const rows = messages.filter((message) => message.lang === lang);
      const paid = count(rows, (m) => m.gold.direction !== "none");
      // Payments are the larger part, and each language has both kinds.
      expect(paid).toBeGreaterThan(rows.length / 2);
      expect(paid).toBeLessThan(rows.length);
    }
  });

  test("no two messages have the same text", () => {
    const texts = messages.map(({ text }) => text);
    expect(texts.filter((text, i) => texts.indexOf(text) !== i)).toEqual([]);
    expect(() => build([{ ...example, template: "Paid" }], 1)).toThrow("same text");
  });

  test("every kind of other message is there, and every message is scored", () => {
    const kinds = new Set(messages.filter((m) => m.gold.direction === "none").map((m) => m.kind));
    expect([...kinds].sort()).toEqual([
      "balance",
      "bill-due",
      "collect-request",
      "declined",
      "fake-credit",
      "fraud-warning",
      "limit",
      "low-balance",
      "offer",
      "otp",
      "reversal-pending",
      "upcoming",
    ]);
    expect(messages.every(isScored)).toBe(true);
  });
});

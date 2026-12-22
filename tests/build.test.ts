import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { intervalRows } from "../src/core/bootstrap.ts";
import { accountDigits, toPaise } from "../src/core/normalise.ts";
import { isScored, scoreMessage } from "../src/core/score.ts";
import { assertRootsApart, build, DEV_SEED, type Family, toJsonl } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { debit, nothing } from "../src/messages/slots.ts";
import { type Named, SHOPS } from "../src/messages/values.ts";

const messages = build(DEV_FAMILIES, DEV_SEED);
/** Latin names of shops, with their names in Hindi letters. */
const BRANDS = new Map<string, string>(
  Object.values(SHOPS)
    .flatMap((group): Named[] => [...group.shops])
    .map((shop) => [shop.name, (shop.hi ?? "").normalize("NFC")]),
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
    for (const { origin } of messages) expect(origin).toBe(`generator 2, seed ${DEV_SEED}`);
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

  test("a misspelt slot stops the build", () => {
    expect(() => build([{ ...example, template: "Paid {amuont}" }], 1)).toThrow("amuont");
    expect(() => build([{ ...example, template: "Paid {amount|roman}" }], 1)).toThrow("roman");
  });
});

describe("names in Hindi letters", () => {
  const [shop] = build([{ ...example, template: "{shop.hi} {amount} {acct.4}" }], 1);
  const [person] = build([{ ...example, template: "{person.hi} {amount} {acct.4}" }], 1);

  test("a brand counts as written and by its own Latin name", () => {
    const { counterparty = [], spans } = shop?.gold ?? {};
    expect(counterparty).toHaveLength(2);
    expect(BRANDS.get(counterparty[1] ?? "")).toBe(counterparty[0]);
    expect(spans?.counterparty).toHaveLength(1);
  });

  test("a person counts only as written", () => {
    expect(person?.gold.counterparty).toEqual([person?.text.split(/ \d/)[0]]);
  });

  test("a Latin name in the text gets no Hindi form", () => {
    expect(build([example], 1)[0]?.gold.counterparty).toHaveLength(1);
  });
});

describe("roots", () => {
  test("two languages may share a root, but one language never repeats it", () => {
    for (const lang of ["en", "hinglish", "hi"]) {
      const roots = DEV_FAMILIES.filter((family) => family.lang === lang).map(({ root }) => root);
      expect(new Set(roots).size).toBe(roots.length);
    }
  });

  test("the number of independent wordings", () => {
    const roots = (...langs: string[]) =>
      new Set(DEV_FAMILIES.filter(({ lang }) => langs.includes(lang)).map(({ root }) => root)).size;
    expect([roots("en"), roots("hinglish"), roots("hi")]).toEqual([34, 17, 9]);
    // The first is what the decision rests on.
    expect([roots("en", "hinglish"), roots("en", "hinglish", "hi")]).toEqual([39, 42]);
  });

  test("a root holds only payments or only other messages, and reaches the message", () => {
    const rows = intervalRows(
      messages.map((message) => ({ message, value: 1 })),
      "root",
    );
    expect(new Set(rows.map((row) => `${row.cluster}/${row.stratum}`)).size).toBe(42);
    expect(new Set(rows.map((row) => row.cluster)).size).toBe(42);
  });

  test("a root in two splits is refused", () => {
    expect(() => assertRootsApart(DEV_FAMILIES)).not.toThrow();
    const other: Family = { ...example, id: "other", split: "sealed" };
    expect(() => assertRootsApart([example, other])).toThrow('root "example"');
    expect(() => build([example, other], 1)).toThrow('root "example"');
  });
});

describe("split sizes", () => {
  test("60 families of 5, by language and type", () => {
    expect(DEV_FAMILIES).toHaveLength(60);
    expect(new Set(DEV_FAMILIES.map((family) => family.id)).size).toBe(60);
    expect(messages).toHaveLength(300);
    expect(new Set(messages.map((message) => message.id)).size).toBe(300);
    for (const { id } of DEV_FAMILIES) expect(count(messages, (m) => m.family === id)).toBe(5);
    const sizes = (["en", "hinglish", "hi"] as const).map((lang) => {
      const rows = messages.filter((message) => message.lang === lang);
      return [count(rows, (m) => m.gold.direction !== "none"), rows.length].map((n) => n / 5);
    });
    expect(sizes).toEqual([
      [23, 34],
      [11, 17],
      [6, 9],
    ]);
  });

  test("every kind of other message is there, and every message is scored", () => {
    const kinds = new Set(messages.filter((m) => m.gold.direction === "none").map((m) => m.kind));
    expect([...kinds].sort()).toEqual([
      "bill-due",
      "collect-request",
      "declined",
      "fake-credit",
      "fraud-warning",
      "limit",
      "offer",
      "otp",
      "reversal-pending",
      "upcoming",
    ]);
    expect(messages.every(isScored)).toBe(true);
  });
});

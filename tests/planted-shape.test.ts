/**
 * Can somebody pick out the planted mistakes by comparing labels with each other, or with what is marked in
 * the message, without reading what the marked place means? Then a careless reader would look careful, so no
 * such rule may do better than chance.
 */
import { describe, expect, test } from "vitest";
import { draftOf } from "../src/check/fix.ts";
import { plantedIn } from "../src/check/plant.ts";
import type { ToCheck } from "../src/check/types.ts";
import { inWords, marksOf } from "../src/check/words.ts";
import { accountDigits, nameKey, toPaise } from "../src/core/normalise.ts";
import type { Gold, Span } from "../src/core/types.ts";
import { build, type Family, fill } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

/** What is marked in the message, and how it compares with the sentence and with the four beside it. */
function markFeatures(message: ToCheck, others: ToCheck[]): Record<string, number> {
  const read = ({ text }: ToCheck, { start, end }: Span) => text.slice(start, end);
  const marked = (from: ToCheck, field: "amountPaise" | "accountTail" | "counterparty") =>
    (from.gold.spans[field] ?? []).map((place) => read(from, place));
  const { amountPaise, accountTail, counterparty } = message.gold;
  const amounts = marked(message, "amountPaise").map(toPaise);
  const accounts = marked(message, "accountTail").map(accountDigits);
  const names = marked(message, "counterparty").map(nameKey);
  const accepted = counterparty.map(nameKey);
  const odd = (get: (from: ToCheck) => unknown) =>
    others.filter((other) => get(other) !== get(message)).length;
  /** Digits become 0, so that only the way of writing is left. */
  const form = (text = "") =>
    text.replace(/\p{Nd}+/gu, (digits) => (digits.length > 2 ? "0" : "00"));
  return {
    "a marked amount that the sentence doesn't say": amounts.filter((a) => a !== amountPaise)
      .length,
    "a marked account that the sentence doesn't say": accounts.filter(
      (a) => !accountTail.includes(a),
    ).length,
    "an account in the sentence that isn't marked": accountTail.filter((a) => !accounts.includes(a))
      .length,
    "a marked name that the sentence doesn't say": names.filter((n) => !accepted.includes(n))
      .length,
    "another number of marks": odd(({ gold }) => marksOf(gold).length),
    "a marked amount written in another way": odd((from) => form(marked(from, "amountPaise")[0])),
    "a marked account of another length": odd((from) => marked(from, "accountTail")[0]?.length),
    "nothing filled in after E": Number(
      message.gold.amountPaise !== null && draftOf(message.gold, message.text).amount === null,
    ),
    "fewer accounts filled in after E": odd(
      ({ gold, text }) => draftOf(gold, text).accounts.length,
    ),
  };
}

/** Rules that look at where the marks stand. They can find a mistake, as a wrong place is what it is. */
function placeFeatures(message: ToCheck, others: ToCheck[]): Record<string, number> {
  const order = ({ gold }: ToCheck) =>
    marksOf(gold)
      .map(({ field }) => field)
      .join();
  const inside = ({ gold, text }: ToCheck) =>
    (gold.spans.accountTail ?? []).filter(({ start }) => /\p{Nd}/u.test(text[start - 1] ?? ""))
      .length;
  return {
    "the marks stand in another order": others.filter((other) => order(other) !== order(message))
      .length,
    "an account marked inside a longer number": inside(message),
  };
}

/** What a label shows, and how it compares with the four beside it. Everything here ignores the text. */
function features(label: Gold, kind: string, others: Gold[]): Record<string, number> {
  const said = (gold: Gold) => inWords(gold, kind);
  const amount = label.amountPaise ?? 0;
  const amounts = others.map((gold) => gold.amountPaise ?? 0);
  const middle = [...amounts].sort((a, b) => a - b)[1] ?? 0;
  const cents = (paise: number) => (paise % 100 === 0 ? 0 : paise % 50 === 0 ? 1 : 2);
  const name = said(label).parts.find(({ field }) => field === "counterparty")?.text ?? "";
  const names = others.map((gold) => gold.counterparty[0] ?? "");
  const odd = (get: (gold: Gold) => unknown) =>
    others.filter((gold) => get(gold) !== get(label)).length;
  const digits = label.accountTail[0] ?? "";
  return {
    "another direction": odd(({ direction }) => direction),
    "another number of accounts": odd(({ accountTail }) => accountTail.length),
    "another number of names": odd(({ counterparty }) => counterparty.length),
    "another count of digits": odd(({ accountTail }) => accountTail[0]?.length),
    "another reason": others.filter((gold) => said(gold).note !== said(label).note).length,
    "a large amount": Math.log(amount + 1) - Math.log(middle + 1),
    "an amount far from the others": Math.abs(Math.log(amount + 1) - Math.log(middle + 1)),
    "the largest amount": amounts.filter((other) => other < amount).length,
    "odd paise": cents(amount),
    "other paise than the rest": odd((gold) => cents(gold.amountPaise ?? 0)),
    "an amount seen before": amounts.filter((other) => other === amount).length,
    "a name seen before": names.filter((other) => other !== "" && other === name).length,
    "a bank as the name": /bank|बैंक/i.test(name) ? 1 : 0,
    "a long name": name.length,
    "words in capitals": odd(({ counterparty: [form = ""] }) => form === form.toUpperCase()),
    "an ID that doesn't fit the name": Number(
      label.counterparty.length === 2 &&
        /@/.test(label.counterparty[1] ?? "") &&
        !(label.counterparty[1] ?? "").includes(
          (label.counterparty[0] ?? "").toLowerCase().split(" ").at(-1) ?? "",
        ),
    ),
    "account digits": Number(digits),
    "account digits that repeat": new Set(digits).size,
    "an account seen before": others.filter((gold) => gold.accountTail[0] === digits).length,
  };
}

/** How often a planted label scores higher than a real one: 0.5 is chance, 1 always. */
function auc(planted: number[], real: number[]): number {
  let wins = 0;
  for (const a of planted) for (const b of real) wins += a > b ? 1 : a === b ? 0.5 : 0;
  return wins / (planted.length * real.length);
}

/** None for a seed where two texts happen to be the same, which the builder refuses. */
function realRows(families: Family[], seed: number): ToCheck[] {
  try {
    return build(families, seed);
  } catch {
    return [];
  }
}
const known = new Map<string, ToCheck | null>();
/** The search for a balance that passes takes long, and all tests here use the same mistakes. */
function plantedOnce(family: Family, seed: number, own: ToCheck[]): ToCheck | null {
  const key = `${family.id} ${seed}`;
  const old = known.get(key);
  const made =
    old === undefined ? plantedIn(family, seed, 0, new Set(own.map(({ text }) => text))) : old;
  known.set(key, made);
  return made;
}
type Rules = (message: ToCheck, others: ToCheck[]) => Record<string, number>;
const byComparing: Rules = (message, others) => ({
  ...features(
    message.gold,
    message.kind,
    others.map(({ gold }) => gold),
  ),
  ...markFeatures(message, others),
});

/** Each family as somebody sees it: four real labels and one wrong one, for many seeds. */
function measure(
  rules: Rules,
  wrong: (planted: ToCheck, real: ToCheck[]) => ToCheck | null,
  seeds = 25,
  families = DEV_FAMILIES,
) {
  const planted: Record<string, number>[] = [];
  const real: Record<string, number>[] = [];
  for (let seed = 1; seed <= seeds; seed += 1) {
    const rows = Map.groupBy(realRows(families, seed), ({ family }) => family);
    for (const family of families) {
      const own: ToCheck[] = rows.get(family.id) ?? [];
      const made = plantedOnce(family, seed, own);
      const extra = made && wrong(made, own);
      if (extra === null) continue;
      // Any of the five real rows can be the one that moves away.
      const five = [...own.toSpliced(seed % own.length, 1), extra];
      for (const message of five) {
        const row = rules(
          message,
          five.filter((other) => other !== message),
        );
        (message === extra ? planted : real).push(row);
      }
    }
  }
  const values = (from: Record<string, number>[], name: string) =>
    from.map((row) => row[name] ?? 0);
  const names = Object.keys(planted[0] ?? {});
  const found = new Map(
    names.map((name) => [name, auc(values(planted, name), values(real, name))]),
  );
  if (process.env.SHOW !== undefined) {
    console.log(planted.length, "mistakes among", real.length, "real labels");
    console.table([...found].map(([rule, value]) => ({ rule, value: value.toFixed(3) })));
  }
  return found;
}

describe("comparing alone doesn't give the planted mistakes away", () => {
  test("no rule about the sentences and the marked values does better than chance", () => {
    for (const [rule, value] of measure(byComparing, (made) => made)) {
      expect(Math.abs(value - 0.5), `${rule}: ${value.toFixed(3)}`).toBeLessThan(0.06);
    }
  }, 120_000);

  // Wrong amounts are few, so they need more seeds. They lie a little closer to the middle than real ones.
  test.each([
    ["amountPaise", 100],
    ["accountTail", 25],
  ] as const)(
    "nor does one for %s alone",
    (field, seeds) => {
      const holdsBalance = (family: Family) =>
        fill(family, 1, 0).slots.some(({ name }) => name === "balance" || name === "available");
      // Only these can have a wrong amount, and the search for one takes long.
      const families = field === "amountPaise" ? DEV_FAMILIES.filter(holdsBalance) : DEV_FAMILIES;
      const only = (made: ToCheck) => (made.planted?.field === field ? made : null);
      for (const [rule, value] of measure(byComparing, only, seeds, families)) {
        expect(Math.abs(value - 0.5), `${rule}: ${value.toFixed(3)}`).toBeLessThan(0.1);
      }
    },
    120_000,
  );

  test("the measurement would notice a turned direction, and a value that isn't the marked one", () => {
    const turned = (made: ToCheck) => {
      const right = made.planted?.right as Gold;
      const direction = right.direction === "debit" ? "credit" : "debit";
      return { ...made, gold: { ...right, direction } } as ToCheck;
    };
    expect(measure(byComparing, turned).get("another direction")).toBeGreaterThan(0.95);
    const elsewhere = (made: ToCheck, own: ToCheck[]) => {
      const right = made.planted?.right as Gold;
      return { ...made, gold: { ...right, amountPaise: own[0]?.gold.amountPaise ?? 0 } };
    };
    const rule = "a marked amount that the sentence doesn't say";
    expect(measure(byComparing, elsewhere).get(rule)).toBeGreaterThan(0.95);
  }, 120_000);

  test("known limit: where the marks stand can give a mistake away", () => {
    const found = measure(placeFeatures, (made) => made);
    expect(Math.max(...found.values())).toBeGreaterThan(0.6);
  }, 120_000);
});

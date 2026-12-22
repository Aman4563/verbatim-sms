/**
 * Can somebody pick out the planted mistakes from the labels alone, without reading a message? Then a
 * careless reader would look careful, so no simple rule may do better than chance.
 */
import { describe, expect, test } from "vitest";
import { plantedIn } from "../src/check/plant.ts";
import type { ToCheck } from "../src/check/types.ts";
import { inWords } from "../src/check/words.ts";
import type { Field, Gold } from "../src/core/types.ts";
import { build } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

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

/** Each payment family as somebody sees it: four real labels and one planted, for many seeds. */
function measure(fields?: Field[]): Map<string, number> {
  const planted: Record<string, number>[] = [];
  const real: Record<string, number>[] = [];
  for (let seed = 1; seed <= 25; seed += 1) {
    const rows = Map.groupBy(build(DEV_FAMILIES, seed), ({ family }) => family);
    for (const family of DEV_FAMILIES) {
      const own: ToCheck[] = rows.get(family.id) ?? [];
      const extra = plantedIn(family, seed, 0, new Set(own.map(({ text }) => text)), fields);
      if (extra === null) continue;
      // Any of the five real rows can be the one that moves away.
      const five = [...own.toSpliced(seed % own.length, 1), extra];
      for (const message of five) {
        const others = five.filter((other) => other !== message).map(({ gold }) => gold);
        const row = features(message.gold, message.kind, others);
        (message === extra ? planted : real).push(row);
      }
    }
  }
  const names = Object.keys(planted[0] ?? {});
  return new Map(
    names.map((name) => [
      name,
      auc(
        planted.map((row) => row[name] ?? 0),
        real.map((row) => row[name] ?? 0),
      ),
    ]),
  );
}

describe("the labels alone don't give the planted mistakes away", () => {
  test("no simple rule does better than chance", () => {
    const found = measure();
    if (process.env.SHOW !== undefined)
      console.table([...found].map(([rule, value]) => ({ rule, value: value.toFixed(3) })));
    for (const [rule, value] of found) {
      expect(Math.abs(value - 0.5), `${rule}: ${value.toFixed(3)}`).toBeLessThan(0.06);
    }
  }, 60_000);

  test("the measurement would notice: a turned direction stands out from the four beside it", () => {
    expect(measure(["direction"]).get("another direction")).toBeGreaterThan(0.95);
  }, 60_000);
});

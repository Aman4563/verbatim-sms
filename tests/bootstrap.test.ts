import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import * as bootstrap from "../src/core/bootstrap.ts";
import { type IntervalOptions, intervalRows } from "../src/core/bootstrap.ts";
import { EXACT_COPY, TWO_PAYMENTS } from "../src/core/score.ts";
import type { Direction, Message } from "../src/core/types.ts";

type Plain = { cluster: string; stratum: string; value: number };

/** Rows by root. The strata "others" and "t" hold messages that are not payments. */
const made = (plain: Plain[]) =>
  intervalRows(
    plain.map(({ cluster: root, stratum, value }, i) => {
      const direction = ["others", "t"].includes(stratum) ? "none" : "debit";
      return { message: { id: `m${i}`, root, gold: { direction } } as Message, value };
    }),
    "root",
  );
const clusterInterval = (rows: Plain[], opts?: IntervalOptions) =>
  bootstrap.clusterInterval(made(rows), opts);
const pairedInterval = (a: Plain[], b: Plain[], opts?: IntervalOptions) =>
  bootstrap.pairedInterval(made(a), made(b), opts);
const resampledMeans = (rows: Plain[]) => bootstrap.resampledMeans(made(rows));

/** 40 families of 5 messages with the same outcome, of which `right` families are right. */
const families = (right: number): Plain[] =>
  Array.from({ length: 200 }, (_, i) => {
    const family = Math.floor(i / 5);
    return { cluster: `f${family}`, stratum: "payments", value: family < right ? 1 : 0 };
  });

const asOther = (row: Plain): Plain => ({ ...row, cluster: `o${row.cluster}`, stratum: "others" });

/** One row per entry in `values`, all in one cluster. */
const cluster = (stratum: string, name: string, values: number[]): Plain[] =>
  values.map((value) => ({ cluster: name, stratum, value }));

const width = ({ low, high }: { low: number; high: number }) => high - low;

/** Chance of at most `k` right families, when each of `n` is right with chance `p`. */
function binomialCdf(k: number, n: number, p: number): number {
  let term = (1 - p) ** n;
  let total = term;
  for (let i = 1; i <= k; i++) {
    term *= ((n - i + 1) / i) * (p / (1 - p));
    total += term;
  }
  return total;
}

/** Largest gap between the resampled distribution and an exact one, over all possible means. */
function largestGap(means: Float64Array, exact: { value: number; atMost: number }[]): number {
  return Math.max(
    ...exact.map(({ value, atMost }) => {
      const share = means.filter((mean) => mean <= value + 1e-9).length / means.length;
      return Math.abs(share - atMost);
    }),
  );
}

// With 10,000 honest resamples, a gap this large has a chance below one in a million
// (Dvoretzky-Kiefer-Wolfowitz inequality).
const MARGIN = Math.sqrt(Math.log(2 / 1e-6) / (2 * 10_000));

describe("against known answers", () => {
  test("interval reference", () => {
    const means = resampledMeans(families(36));
    expect(means[249]).toBe(0.8);
    expect(means[9750]).toBe(0.975);
  });

  // Exact two-sided 95% intervals for n families, computed separately from binomial sums.
  test.each([
    [36, 0.763363, 0.975],
    [39, 0.868414, 1],
    [40, 0.911903, 1],
    [1, 0, 0.131586],
    [0, 0, 0.088097],
  ])("%i of 40 families right gives the wider of the two methods", (right, low, high) => {
    const interval = clusterInterval(families(right));
    expect(interval.low).toBeCloseTo(low, 5);
    expect(interval.high).toBeCloseTo(high, 5);
  });

  test("one wrong message out of 200 doesn't narrow the interval", () => {
    const all = clusterInterval(families(40));
    const rows = families(40).map((row, i) => (i === 0 ? { ...row, value: 0 } : row));
    const { low, high, noVariation } = clusterInterval(rows);
    expect(noVariation).toBe(false);
    expect(low).toBeLessThan(all.low);
    expect(low).toBeGreaterThan(all.low - 0.01);
    expect(high).toBe(1);
  });

  test("paired reference", () => {
    const { mean, low, high } = pairedInterval(families(28), families(20));
    expect(mean).toBeCloseTo(0.2, 12);
    expect(Math.abs(low - 0.075)).toBeLessThanOrEqual(0.025 + 1e-9);
    expect(Math.abs(high - 0.325)).toBeLessThanOrEqual(0.025 + 1e-9);
    // Student's t for 39 degrees of freedom is 2.022691. The variance of 8 ones in 40 is 6.4 / 39.
    expect(high - mean).toBeCloseTo(2.022691 * Math.sqrt(6.4 / 39 / 40), 6);
  });

  test("equal clusters follow the binomial distribution", () => {
    const exact = Array.from({ length: 41 }, (_, k) => ({
      value: k / 40,
      atMost: binomialCdf(k, 40, 0.9),
    }));
    expect(largestGap(resampledMeans(families(36)), exact)).toBeLessThan(MARGIN);
  });

  test("unequal clusters in two strata match a full enumeration", () => {
    const payments = [[1], [0, 1], [0, 0, 0, 1]];
    const others = [[1, 1, 1], [0]];
    const rows = [
      ...payments.flatMap((values, i) => cluster("payments", `p${i}`, values)),
      ...others.flatMap((values, i) => cluster("others", `o${i}`, values)),
    ];
    // All 3 x 3 x 3 x 2 x 2 equally likely draws.
    const means: number[] = [];
    for (const a of payments)
      for (const b of payments)
        for (const c of payments)
          for (const d of others)
            for (const e of others) {
              const drawn = [...a, ...b, ...c, ...d, ...e];
              means.push(drawn.reduce((sum, value) => sum + value, 0) / drawn.length);
            }
    expect(means).toHaveLength(108);
    const exact = means.map((value) => ({
      value,
      atMost: means.filter((mean) => mean <= value + 1e-9).length / means.length,
    }));
    expect(largestGap(resampledMeans(rows), exact)).toBeLessThan(MARGIN);
  });
});

describe("clusterInterval", () => {
  test("the cuts are the 250th and the 9,751st of 10,000 resamples", () => {
    // A few large families decide here, so the resamples vary more than the exact interval allows for.
    const rows = Array.from({ length: 42 }, (_, i) =>
      i < 12
        ? cluster(i < 8 ? "payments" : "others", `big${i}`, Array(30).fill(i % 2))
        : cluster(i < 30 ? "payments" : "others", `small${i}`, [((i * 37) % 101) / 128]),
    ).flat();
    const means = resampledMeans(rows);
    const { low, high } = clusterInterval(rows);
    expect(low).toBe(means[249]);
    expect(high).toBe(means[9750]);
    // Neighbours differ, so a cut in another place would show.
    expect(new Set([means[124], means[248], means[249], means[250]]).size).toBe(4);
    expect(new Set([means[9749], means[9750], means[9751], means[9875]]).size).toBe(4);
  });

  test("clusters matter", () => {
    const together = families(36);
    const apart = together.map((row, i) => ({ ...row, cluster: `m${i}` }));
    expect(width(clusterInterval(apart))).toBeLessThan(width(clusterInterval(together)));
  });

  test("each stratum keeps its size in every resample", () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => cluster("payments", `p${i}`, [1, 1])).flat(),
      ...Array.from({ length: 3 }, (_, i) => cluster("others", `o${i}`, [0, 0])).flat(),
    ];
    const { mean, low, high } = clusterInterval(rows);
    expect(mean).toBeCloseTo(2 / 3, 12);
    expect(new Set(resampledMeans(rows)).size).toBe(1);
    expect(low).toBeLessThan(mean);
    expect(high).toBeGreaterThan(mean);
  });

  test("the mean counts messages, not clusters", () => {
    const rows = [...cluster("s", "a", [1]), ...cluster("s", "b", [0, 0, 0])];
    expect(clusterInterval(rows).mean).toBe(0.25);
  });

  test("the same seed repeats, another seed differs", () => {
    const rows = families(36).map((row, i) => ({ ...row, value: ((i * 7) % 11) / 16 }));
    const means = (seed: number) => bootstrap.resampledMeans(made(rows), { seed });
    expect(means(5)).toEqual(means(5));
    expect(means(5)).not.toEqual(means(6));
  });

  test("the order of the rows doesn't matter", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      cluster: `c${(i * 7) % 11}`,
      stratum: (i * 7) % 11 < 6 ? "payments" : "others",
      value: ((i * i * 37) % 101) / 128,
    }));
    expect(clusterInterval(rows.toReversed())).toEqual(clusterInterval(rows));
  });

  test("a lower level is narrower", () => {
    const rows = families(30);
    expect(width(clusterInterval(rows, { level: 0.8 }))).toBeLessThan(width(clusterInterval(rows)));
  });

  test.each<[string, Plain[], object]>([
    ["no rows", [], {}],
    ["a value that isn't a number", cluster("s", "a", [Number.NaN]), {}],
    ["a value above 1", cluster("s", "a", [2]), {}],
    ["a value below 0", cluster("s", "a", [-1]), {}],
    ["one cluster in two strata", [...cluster("s", "a", [1]), ...cluster("t", "a", [1])], {}],
    ["too few resamples for the level", cluster("s", "a", [1]), { resamples: 10 }],
    ["a level of 1", cluster("s", "a", [1]), { level: 1 }],
  ])("refuses %s", (_, rows, opts) => {
    expect(() => clusterInterval(rows, opts)).toThrow();
  });
});

describe("pairedInterval", () => {
  const layout = fc.array(
    fc.record({
      cluster: fc.constantFrom("a", "b", "c", "d", "e"),
      // Many different values make ties rare, so a cut that is off by one shows.
      a: fc.integer({ min: 0, max: 1024 }).map((n) => n / 1024),
      b: fc.integer({ min: 0, max: 1024 }).map((n) => n / 1024),
    }),
    { minLength: 1, maxLength: 40 },
  );
  const rowsOf = (items: { cluster: string; a: number; b: number }[], tool: "a" | "b") =>
    items.map((item) => ({
      cluster: item.cluster,
      stratum: item.cluster < "c" ? "payments" : "others",
      value: item[tool],
    }));

  test("swapping the tools negates the difference", async () => {
    await fc.assert(
      fc.property(layout, fc.integer(), (items, seed) => {
        const opts = { level: 0.8 + (Math.abs(seed) % 19) / 100 };
        const forward = pairedInterval(rowsOf(items, "a"), rowsOf(items, "b"), opts);
        const back = pairedInterval(rowsOf(items, "b"), rowsOf(items, "a"), opts);
        expect(back.mean === -forward.mean).toBe(true);
        expect(back.low === -forward.high).toBe(true);
        expect(back.high === -forward.low).toBe(true);
      }),
    );
  });

  test("a tool against itself has mean zero and an honest interval", () => {
    const { mean, low, high } = pairedInterval(families(36), families(36));
    expect(mean).toBe(0);
    expect(high).toBeCloseTo(1 - 0.05 ** (1 / 40), 10);
    expect(low).toBe(-high);
  });

  test("a few differing families never give less than no differing family", () => {
    const base = families(20);
    const one = base.map((row) => (row.cluster === "f30" ? { ...row, value: 1 } : row));
    const none = pairedInterval(base, base);
    const some = pairedInterval(one, base);
    expect(some.high - some.mean).toBeGreaterThanOrEqual(none.high - 1e-3);
    expect(some.low).toBeLessThan(0);
  });

  test("the same kinds of messages are compared within each stratum", () => {
    // The tools differ by the same amount within each kind, so only the exact part is left.
    const a = [...same("payments", 20, 1, 1), ...same("others", 20, 1, 0)];
    const b = [...same("payments", 20, 1, 0), ...same("others", 20, 1, 0)];
    const { mean, low, noVariation, bound } = pairedInterval(a, b);
    expect(mean).toBe(0.5);
    expect(noVariation).toBe(true);
    expect(low).toBe(bound?.low);
  });

  test("a single family in one kind still counts", () => {
    const a = [...same("payments", 6, 5, 1), ...cluster("others", "o", [1, 1, 1, 1, 0])];
    const b = [...same("payments", 6, 5, 0), ...cluster("others", "o", [0, 0, 0, 0, 0])];
    const { low, high, mean } = pairedInterval(a, b);
    expect(low).toBeLessThan(mean);
    expect(high).toBeLessThanOrEqual(1);
    // 40 families without a difference, and one of 20 messages where only the second tool is right:
    // the large one lies 13.33 of 60 messages from the mean, times 2.022691 for 39 degrees of freedom.
    const large = pairedInterval(
      [...same("payments", 40, 1, 1), ...same("others", 1, 20, 0)],
      [...same("payments", 40, 1, 1), ...same("others", 1, 20, 1)],
    );
    expect(large.low).toBeCloseTo(-1 / 3 - (2.022691 * 40) / 3 / 60, 5);
  });

  test("swapping negates exactly even if rows are ordered differently", () => {
    const share = (i: number) => ({
      cluster: `c${i % 7}`,
      stratum: "payments",
      value: (i % 10) / 10,
    });
    const a = made(Array.from({ length: 50 }, (_, i) => share(i)));
    const b = made(
      Array.from({ length: 50 }, (_, i) => ({ ...share(i), value: (i * 0.7654321) % 1 })),
    );
    const back = bootstrap.pairedInterval(b.toReversed(), a);
    const forward = bootstrap.pairedInterval(a, b.toReversed());
    expect([back.mean, back.low, back.high]).toEqual([-forward.mean, -forward.high, -forward.low]);
  });

  test("rows are matched by message, whatever their order", () => {
    const a = made(families(28));
    const b = made(families(20));
    const mixed = b.toSorted((x, y) => (x.id < y.id ? -1 : 1));
    expect(mixed).not.toEqual(b);
    expect(bootstrap.pairedInterval(a, mixed)).toEqual(bootstrap.pairedInterval(a, b));
  });

  test("refuses rows of other messages", () => {
    const rows = made(families(36));
    expect(() => bootstrap.pairedInterval(rows, rows.slice(1))).toThrow("same messages");
    expect(() => bootstrap.pairedInterval(rows.slice(1), rows)).toThrow("same messages");
    expect(() => bootstrap.pairedInterval(rows.slice(1), rows.slice(0, -1))).toThrow(
      "same messages",
    );
    const twice = [...rows.slice(1), ...rows.slice(1, 2)];
    expect(() => bootstrap.pairedInterval(twice, rows)).toThrow("twice");
    expect(() => bootstrap.clusterInterval(twice)).toThrow("twice");
  });

  test("refuses the same message with another root", () => {
    const rows = families(36);
    const other = rows.map((row, i) => (i === 0 ? { ...row, cluster: "new" } : row));
    expect(() => pairedInterval(rows, other)).toThrow("root");
  });
});

/** `count` families of `size` messages that all have the same value. */
function same(stratum: string, count: number, size: number, value: number): Plain[] {
  return Array.from({ length: count }, (_, i) =>
    cluster(stratum, `${stratum}${i}`, Array(size).fill(value)),
  ).flat();
}

describe("no variation between families", () => {
  test("ordinary intervals carry no bound", () => {
    expect(clusterInterval(families(36))).toMatchObject({ noVariation: false, bound: null });
    expect(clusterInterval(families(39)).noVariation).toBe(false);
    expect(clusterInterval(families(1)).noVariation).toBe(false);
  });

  test("all right gives the exact lower bound on the number of families", () => {
    const { high, noVariation, bound } = clusterInterval(families(40));
    expect({ high, noVariation }).toEqual({ high: 1, noVariation: true });
    // The chance that 40 of 40 families are right is 5% at this share, and less below it.
    expect((bound?.low ?? 0) ** 40).toBeCloseTo(0.05, 10);
    expect(bound?.high).toBe(1);
  });

  test("all wrong gives the exact upper bound", () => {
    const { bound } = clusterInterval(families(0));
    expect((1 - (bound?.high ?? 0)) ** 40).toBeCloseTo(0.05, 10);
    expect(bound?.low).toBe(0);
  });

  test("low and high are never narrower than the bound", () => {
    for (const rows of [families(40), families(0), same("payments", 3, 4, 0.5)]) {
      const { low, high, bound } = clusterInterval(rows);
      expect(low).toBeLessThanOrEqual(bound?.low ?? -1);
      expect(high).toBeGreaterThanOrEqual(bound?.high ?? 2);
      expect(high - low).toBeGreaterThan(0.05);
    }
  });

  test("a large family counts for its size", () => {
    const rows = [...cluster("s", "big", Array(100).fill(1)), ...same("s", 9, 1, 1)];
    // The large family alone could be unlike the others with a 5% chance.
    const { low, bound } = clusterInterval(rows);
    expect(bound?.low).toBeCloseTo(0.128, 3);
    expect(low).toBe(bound?.low);
    const wrong = clusterInterval(rows.map((row) => ({ ...row, value: 0 })));
    expect(wrong.high).toBeCloseTo(1 - 0.128, 3);
    // One small family that is wrong doesn't remove this.
    const nearly = rows.map((row) => (row.cluster === "s8" ? { ...row, value: 0 } : row));
    expect(clusterInterval(nearly).low).toBeLessThan(0.128);
  });

  test("one kind that varies ends the bound, even if the other doesn't", () => {
    const rows = [...same("payments", 10, 5, 1), ...families(20).map(asOther)];
    const { noVariation, bound, low, high } = clusterInterval(rows);
    expect({ noVariation, bound }).toEqual({ noVariation: false, bound: null });
    expect(low).toBeLessThan(0.6);
    expect(high).toBeGreaterThan(0.6);
  });

  test("one family says almost nothing", () => {
    expect(clusterInterval(cluster("s", "a", [1, 1, 1])).bound?.low).toBeCloseTo(0.05, 10);
  });

  test("the level sets the bound", () => {
    const { bound } = clusterInterval(families(40), { level: 0.9 });
    expect((bound?.low ?? 0) ** 40).toBeCloseTo(0.1, 10);
  });

  test("families that are all partly right are bounded on both sides", () => {
    const rows = ["a", "b", "c"].flatMap((name) => cluster("s", name, [1, 1, 1, 0]));
    const { noVariation, bound } = clusterInterval(rows);
    const share = 0.05 ** (1 / 3);
    expect(noVariation).toBe(true);
    expect(bound?.low).toBeCloseTo(0.75 * share, 10);
    expect(bound?.high).toBeCloseTo(0.75 * share + (1 - share), 10);
  });

  test("two tools that never differ are bounded around zero", () => {
    const { noVariation, bound } = pairedInterval(families(36), families(36));
    expect(noVariation).toBe(true);
    expect(bound?.high).toBeCloseTo(1 - 0.05 ** (1 / 40), 10);
    expect(bound?.low).toBeCloseTo(-(bound?.high ?? 0), 10);
  });

  test("equal family sizes give the same bound as one stratum", () => {
    const rows = [...same("payments", 40, 5, 1), ...same("others", 20, 5, 1)];
    expect(clusterInterval(rows).bound?.low).toBeCloseTo(0.05 ** (1 / 60), 10);
  });

  test.each([
    ["all right, few families with many messages", 1, 1],
    ["one kind all right, the other all wrong", 1, 0],
  ])("two strata take the worst case: %s", (_, payments, others) => {
    const rows = [...same("payments", 30, 2, payments), ...same("others", 4, 10, others)];
    const { noVariation, bound } = clusterInterval(rows);
    expect(noVariation).toBe(true);
    // Try every split of the doubt between the strata: p^30 * q^4 = 5%.
    let [low, high] = [1, 0];
    for (let i = 0; i <= 200_000; i++) {
      const p = 0.05 ** ((1 / 30) * (i / 200_000));
      const q = (0.05 / p ** 30) ** (1 / 4);
      low = Math.min(low, 0.6 * p * payments + 0.4 * q * others);
      high = Math.max(high, 0.6 * (1 - p + p * payments) + 0.4 * (1 - q + q * others));
    }
    expect(bound?.low).toBeCloseTo(low, 6);
    expect(bound?.high).toBeCloseTo(high, 6);
    // Pooling the families would be less cautious.
    expect(bound?.low).toBeLessThan(clusterInterval(rows).mean * 0.05 ** (1 / 34));
  });
});

describe("intervalRows", () => {
  const item = (bank: string, root: string, direction: Direction, value: number) => ({
    message: { id: root, bank, root, gold: { direction } } as Message,
    value,
  });
  const items = [
    item("A", "f1", "debit", 1),
    item("A", "f2", "none", 0),
    item("B", "f3", "credit", 1),
    item("B", "f4", "none", 1),
  ];

  test("roots are drawn apart for payments and others", () => {
    expect(intervalRows(items, "root")).toEqual([
      { id: "f1", cluster: "f1", stratum: "payment", value: 1 },
      { id: "f2", cluster: "f2", stratum: "other", value: 0 },
      { id: "f3", cluster: "f3", stratum: "payment", value: 1 },
      { id: "f4", cluster: "f4", stratum: "other", value: 1 },
    ]);
  });

  test("banks are always drawn together", () => {
    const rows = intervalRows(items, "bank");
    expect(rows.map((row) => row.cluster)).toEqual(["A", "A", "B", "B"]);
    expect(new Set(rows.map((row) => row.stratum)).size).toBe(1);
    expect(bootstrap.clusterInterval(rows).mean).toBe(0.75);
  });

  test("rows built or changed by hand are refused, even if no bank is split", () => {
    const rows = intervalRows(items, "bank");
    const byHand = [
      { id: "x", cluster: "A", stratum: "payment", value: 1 },
      { id: "y", cluster: "B", stratum: "other", value: 0 },
    ];
    const changed = rows.map((row) => ({ ...row, stratum: `${row.cluster} only` }));
    for (const bad of [byHand, changed, [...rows, ...byHand]]) {
      expect(() => bootstrap.clusterInterval(bad)).toThrow("intervalRows");
      expect(() => bootstrap.resampledMeans(bad)).toThrow("intervalRows");
      expect(() => bootstrap.pairedInterval(bad, bad)).toThrow("intervalRows");
    }
    expect(() => Object.assign(rows[0] ?? {}, { stratum: "payment" })).toThrow();
  });

  test("rows can be filtered and put in another order", () => {
    const rows = intervalRows(items, "root");
    expect(bootstrap.clusterInterval(rows.slice(1).toReversed()).mean).toBeCloseTo(2 / 3, 12);
  });

  test("families that share a root count once", () => {
    const languages = ["en", "hinglish", "hi"].map((lang) => ({
      message: { ...item("A", "atm", "debit", 1).message, id: lang, family: `${lang}-atm` },
      value: 1,
    }));
    const rows = intervalRows(languages, "root");
    expect(new Set(rows.map((row) => row.cluster))).toEqual(new Set(["atm"]));
    // One root that is right says as little as one family did.
    expect(bootstrap.clusterInterval(rows).bound?.low).toBeCloseTo(0.05, 12);
  });

  test("clustering by family is refused, even if the types are bypassed", () => {
    const by = "family" as unknown as "root";
    expect(() => intervalRows(items, by)).toThrow('by "root" or "bank"');
  });

  test.each([undefined, "", " "])("a message with the root %j is refused", (root) => {
    const message = { ...items[0]?.message, root } as unknown as Message;
    expect(() => intervalRows([{ message, value: 1 }], "root")).toThrow("has no root");
  });

  test("a root in two sets of messages is refused", () => {
    const [first, second] = ["dev", "sealed"].map((split, i) => ({
      message: { ...item("A", "atm", "debit", 1).message, id: `m${i}`, split },
      value: 1,
    }));
    if (!first || !second) throw new Error("no items");
    expect(() => intervalRows([first, second], "root")).toThrow("in two sets");
    expect(() => intervalRows([first, second], "bank")).not.toThrow();
  });

  test.each(["ATM", "atm out", "atm_out", "-atm", "atm-", "a--b", "एटीएम", " atm", "1atm"])(
    "the root name %j is refused, so that one root can't be written two ways",
    (root) => {
      const message = { ...items[0]?.message, root } as Message;
      expect(() => intervalRows([{ message, value: 1 }], "root")).toThrow("lowercase");
    },
  );

  test("rows by root and rows by bank can't be in one interval", () => {
    const [byRoot, byBank] = [
      intervalRows(items.slice(0, 1), "root"),
      intervalRows(items.slice(1), "bank"),
    ];
    expect(() => bootstrap.clusterInterval([...byRoot, ...byBank])).toThrow("root and by bank");
    // The bank is called like the root, so nothing else could tell them apart.
    const message = { ...items[0]?.message, bank: "same", root: "same" } as Message;
    const pair = [{ message, value: 1 }];
    expect(() =>
      bootstrap.pairedInterval(intervalRows(pair, "root"), intervalRows(pair, "bank")),
    ).toThrow("root and by bank");
  });

  test.each(["root", "bank"] as const)("two sets by %s must come from one call", (by) => {
    const row = (id: string, root: string, split: string) => ({
      message: { ...items[0]?.message, id, root, split } as Message,
      value: 1,
    });
    const [dev, more, sealed] = [
      row("a", "one", "dev"),
      row("b", "two", "dev"),
      row("c", "three", "sealed"),
    ];
    const apart = [...intervalRows([dev], by), ...intervalRows([sealed], by)];
    expect(() => bootstrap.clusterInterval(apart)).toThrow("two sets");
    // One call checks the roots of both sets, and says openly that both are meant.
    expect(() => bootstrap.clusterInterval(intervalRows([dev, sealed], by))).not.toThrow();
    const sameSet = [...intervalRows([dev], by), ...intervalRows([more], by)];
    expect(() => bootstrap.clusterInterval(sameSet)).not.toThrow();
  });

  test.each([EXACT_COPY, TWO_PAYMENTS])("a message of kind %s is refused", (kind) => {
    const message = { ...items[0]?.message, kind } as Message;
    expect(() => intervalRows([{ message, value: 1 }], "root")).toThrow("scored");
  });
});

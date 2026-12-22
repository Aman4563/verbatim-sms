import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import * as bootstrap from "../src/core/bootstrap.ts";
import { type IntervalOptions, type IntervalRow, intervalRows } from "../src/core/bootstrap.ts";
import type { Direction, Message } from "../src/core/types.ts";

/** Rows by family. The strata "others" and "t" hold messages that are not payments. */
const made = (plain: IntervalRow[]) =>
  intervalRows(
    plain.map(({ cluster: family, stratum, value }) => {
      const direction = ["others", "t"].includes(stratum) ? "none" : "debit";
      return { message: { family, gold: { direction } } as Message, value };
    }),
    "family",
  );
const clusterInterval = (rows: IntervalRow[], opts?: IntervalOptions) =>
  bootstrap.clusterInterval(made(rows), opts);
const pairedInterval = (a: IntervalRow[], b: IntervalRow[], opts?: IntervalOptions) =>
  bootstrap.pairedInterval(made(a), made(b), opts);
const resampledMeans = (rows: IntervalRow[]) => bootstrap.resampledMeans(made(rows));

/** 40 families of 5 messages with the same outcome, of which `right` families are right. */
const families = (right: number): IntervalRow[] =>
  Array.from({ length: 200 }, (_, i) => {
    const family = Math.floor(i / 5);
    return { cluster: `f${family}`, stratum: "payments", value: family < right ? 1 : 0 };
  });

/** One row per entry in `values`, all in one cluster. */
const cluster = (stratum: string, name: string, values: number[]): IntervalRow[] =>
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
    const { mean, low, high } = clusterInterval(families(36));
    expect(mean).toBe(0.9);
    expect(Math.abs(low - 0.8)).toBeLessThanOrEqual(0.025 + 1e-9);
    expect(Math.abs(high - 0.975)).toBeLessThanOrEqual(0.025 + 1e-9);
  });

  test("paired reference", () => {
    const { mean, low, high } = pairedInterval(families(28), families(20));
    expect(mean).toBeCloseTo(0.2, 12);
    expect(Math.abs(low - 0.075)).toBeLessThanOrEqual(0.025 + 1e-9);
    expect(Math.abs(high - 0.325)).toBeLessThanOrEqual(0.025 + 1e-9);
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
    expect(low).toBe(mean);
    expect(high).toBe(mean);
  });

  test("the mean counts messages, not clusters", () => {
    const rows = [...cluster("s", "a", [1]), ...cluster("s", "b", [0, 0, 0])];
    expect(clusterInterval(rows).mean).toBe(0.25);
  });

  test("the same seed repeats, another seed differs", () => {
    const rows = families(36).map((row, i) => ({ ...row, value: ((i * 7) % 11) / 16 }));
    expect(clusterInterval(rows, { seed: 5 })).toEqual(clusterInterval(rows, { seed: 5 }));
    expect(clusterInterval(rows, { seed: 5 })).not.toEqual(clusterInterval(rows, { seed: 6 }));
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

  test.each<[string, IntervalRow[], object]>([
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
        const opts = { resamples: 200, seed };
        const forward = pairedInterval(rowsOf(items, "a"), rowsOf(items, "b"), opts);
        const back = pairedInterval(rowsOf(items, "b"), rowsOf(items, "a"), opts);
        expect(back.mean === -forward.mean).toBe(true);
        expect(back.low === -forward.high).toBe(true);
        expect(back.high === -forward.low).toBe(true);
      }),
    );
  });

  test("a tool against itself is exactly zero", () => {
    expect(pairedInterval(families(36), families(36))).toMatchObject({
      mean: 0,
      low: 0,
      high: 0,
    });
  });

  test("refuses rows that don't line up", () => {
    const rows = families(36);
    expect(() => pairedInterval(rows, rows.slice(1))).toThrow();
    expect(() => pairedInterval(rows, rows.toReversed())).toThrow();
  });
});

describe("no variation between families", () => {
  /** `count` families of `size` messages that all have the same value. */
  const same = (stratum: string, count: number, size: number, value: number) =>
    Array.from({ length: count }, (_, i) =>
      cluster(stratum, `${stratum}${i}`, Array(size).fill(value)),
    ).flat();

  test("ordinary intervals carry no bound", () => {
    expect(clusterInterval(families(36))).toMatchObject({ noVariation: false, bound: null });
    expect(clusterInterval(families(39)).noVariation).toBe(false);
    expect(clusterInterval(families(1)).noVariation).toBe(false);
  });

  test("all right gives the exact lower bound on the number of families", () => {
    const { low, high, noVariation, bound } = clusterInterval(families(40));
    expect({ low, high, noVariation }).toEqual({ low: 1, high: 1, noVariation: true });
    // The chance that 40 of 40 families are right is 5% at this share, and less below it.
    expect((bound?.low ?? 0) ** 40).toBeCloseTo(0.05, 10);
    expect(bound?.high).toBe(1);
  });

  test("all wrong gives the exact upper bound", () => {
    const { bound } = clusterInterval(families(0));
    expect((1 - (bound?.high ?? 0)) ** 40).toBeCloseTo(0.05, 10);
    expect(bound?.low).toBe(0);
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
  const item = (bank: string, family: string, direction: Direction, value: number) => ({
    message: { bank, family, gold: { direction } } as Message,
    value,
  });
  const items = [
    item("A", "f1", "debit", 1),
    item("A", "f2", "none", 0),
    item("B", "f3", "credit", 1),
    item("B", "f4", "none", 1),
  ];

  test("families are drawn apart for payments and others", () => {
    expect(intervalRows(items, "family")).toEqual([
      { cluster: "f1", stratum: "payment", value: 1 },
      { cluster: "f2", stratum: "other", value: 0 },
      { cluster: "f3", stratum: "payment", value: 1 },
      { cluster: "f4", stratum: "other", value: 1 },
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
      { cluster: "A", stratum: "payment", value: 1 },
      { cluster: "B", stratum: "other", value: 0 },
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
    const rows = intervalRows(items, "family");
    expect(bootstrap.clusterInterval(rows.slice(1).toReversed()).mean).toBeCloseTo(2 / 3, 12);
  });
});

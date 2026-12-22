import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import {
  clusterInterval,
  type IntervalRow,
  pairedInterval,
  resampledMeans,
} from "../src/core/bootstrap.ts";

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
    const rows = families(36).map((row, i) => ({ ...row, value: ((i * 7) % 11) / 11 }));
    expect(clusterInterval(rows, { seed: 5 })).toEqual(clusterInterval(rows, { seed: 5 }));
    expect(clusterInterval(rows, { seed: 5 })).not.toEqual(clusterInterval(rows, { seed: 6 }));
  });

  test("the order of the rows doesn't matter", () => {
    const rows = Array.from({ length: 30 }, (_, i) => ({
      cluster: `c${(i * 7) % 11}`,
      stratum: (i * 7) % 11 < 6 ? "payments" : "others",
      value: (i * i * 37) % 101,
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
      // Whole numbers add up exactly. A wide range makes ties rare, so a cut that is off by one shows.
      a: fc.integer({ min: 0, max: 1000 }),
      b: fc.integer({ min: 0, max: 1000 }),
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
    expect(pairedInterval(families(36), families(36))).toEqual({ mean: 0, low: 0, high: 0 });
  });

  test("refuses rows that don't line up", () => {
    const rows = families(36);
    expect(() => pairedInterval(rows, rows.slice(1))).toThrow();
    expect(() => pairedInterval(rows, rows.toReversed())).toThrow();
  });
});

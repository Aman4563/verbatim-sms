import { describe, expect, test } from "vitest";
import { betaBelow, shareInterval, studentReach } from "../src/core/distributions.ts";

/** Chance of at most k hits in n tries, added up term by term. */
function atMost(k: number, n: number, p: number): number {
  let [term, total] = [(1 - p) ** n, 0];
  for (let i = 0; i <= k; i++) {
    total += term;
    term *= ((n - i) / (i + 1)) * (p / (1 - p));
  }
  return total;
}

test("the beta function agrees with sums of binomial terms", () => {
  for (const n of [1, 5, 40, 180])
    for (const p of [0.02, 0.3, 0.5, 0.9])
      for (let k = 0; k < n; k++)
        expect(1 - betaBelow(p, k + 1, n - k)).toBeCloseTo(atMost(k, n, p), 10);
});

describe("shareInterval", () => {
  test("each end leaves 2.5% on its side", () => {
    for (const [hits, n] of [
      [36, 40],
      [1, 40],
      [5, 9],
      [170, 180],
    ] as const) {
      const [low, high] = shareInterval(hits, n, 0.95);
      expect(1 - atMost(hits - 1, n, low)).toBeCloseTo(0.025, 10);
      expect(atMost(hits, n, high)).toBeCloseTo(0.025, 10);
    }
  });

  test("none and all reach 0 and 1", () => {
    expect(shareInterval(0, 40, 0.95)[0]).toBe(0);
    expect(shareInterval(40, 40, 0.95)[1]).toBe(1);
    expect(shareInterval(40, 40, 0.95)[0] ** 40).toBeCloseTo(0.025, 10);
  });

  test("a partly right family lies between its neighbours", () => {
    const low = (hits: number) => shareInterval(hits, 40, 0.95)[0];
    expect(low(39.8)).toBeGreaterThan(low(39));
    expect(low(39.8)).toBeLessThan(low(40));
  });
});

// From published tables.
test.each([
  [1, 0.95, 12.706],
  [2, 0.95, 4.303],
  [10, 0.95, 2.228],
  [30, 0.95, 2.042],
  [120, 0.95, 1.98],
  [10, 0.9, 1.812],
])("Student's t for %i degrees of freedom at %d", (freedom, level, reach) => {
  expect(studentReach(freedom, level)).toBeCloseTo(reach, 3);
});

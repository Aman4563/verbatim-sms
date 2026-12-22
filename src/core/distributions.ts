/** Exact limits for shares and means, without a statistics library. */

/** Natural logarithm of the gamma function, for x above 0 (Stirling's series). */
function logGamma(x: number): number {
  let shift = 0;
  let z = x;
  while (z < 15) {
    shift += Math.log(z);
    z += 1;
  }
  const series = 1 / (12 * z) - 1 / (360 * z ** 3) + 1 / (1260 * z ** 5);
  return (z - 0.5) * Math.log(z) - z + Math.log(2 * Math.PI) / 2 + series - shift;
}

/** Chance that a beta variable is below x: the regularised incomplete beta function. */
export function betaBelow(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // The fraction below converges fast on this side. The other side mirrors it.
  if (x > (a + 1) / (a + b + 2)) return 1 - betaBelow(1 - x, b, a);
  const front = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log1p(-x),
  );
  // Lentz's method for the continued fraction.
  const tiny = 1e-300;
  const safe = (value: number) => (Math.abs(value) < tiny ? tiny : value);
  let c = 1;
  let d = 1 / safe(1 - ((a + b) * x) / (a + 1));
  let fraction = d;
  for (let m = 1; m < 10_000; m++) {
    const even = (m * (b - m) * x) / ((a + 2 * m - 1) * (a + 2 * m));
    d = 1 / safe(1 + even * d);
    c = safe(1 + even / c);
    fraction *= d * c;
    const odd = (-(a + m) * (a + b + m) * x) / ((a + 2 * m) * (a + 2 * m + 1));
    d = 1 / safe(1 + odd * d);
    c = safe(1 + odd / c);
    fraction *= d * c;
    if (Math.abs(d * c - 1) < 1e-15) break;
  }
  return (front * fraction) / a;
}

/** Where a rising function of x between `low` and `high` reaches `target`. */
function solve(rising: (x: number) => number, target: number, low: number, high: number): number {
  let [from, to] = [low, high];
  for (let i = 0; i < 100; i++) {
    const middle = (from + to) / 2;
    if (rising(middle) < target) from = middle;
    else to = middle;
  }
  return (from + to) / 2;
}

/**
 * The exact two-sided interval for a share, by Clopper and Pearson, when `hits` of `n` were seen.
 * `hits` may be a fraction, for families that are partly right.
 */
export function shareInterval(hits: number, n: number, level: number): [number, number] {
  const tail = (1 - level) / 2;
  const low = hits <= 0 ? 0 : solve((x) => betaBelow(x, hits, n - hits + 1), tail, 0, 1);
  const high = hits >= n ? 1 : solve((x) => betaBelow(x, hits + 1, n - hits), 1 - tail, 0, 1);
  return [low, high];
}

/** How many standard errors a two-sided Student's t interval reaches. */
export function studentReach(freedom: number, level: number): number {
  const inside = (t: number) => 1 - betaBelow(freedom / (freedom + t * t), freedom / 2, 1 / 2);
  return solve(inside, level, 0, 1e6);
}

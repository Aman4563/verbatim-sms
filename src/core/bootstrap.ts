/**
 * Percentile bootstrap intervals for messages that come in groups.
 *
 * Messages of one family share their wording, so a tool tends to get all of them right or all of
 * them wrong. Each resample therefore draws whole clusters, with replacement, as many as there are.
 * It does so within each stratum, so the number of payment families and other families never changes.
 * The number of messages can, if families differ in size.
 *
 * If every cluster has the same outcome, no resample can differ and the interval has no width. That
 * means "no variation was seen", not "no uncertainty".
 */

export interface IntervalRow {
  cluster: string;
  stratum: string;
  /** 1 for right and 0 for wrong, or any other number to average. */
  value: number;
}

export interface IntervalOptions {
  resamples?: number;
  level?: number;
  seed?: number;
}

export interface Interval {
  mean: number;
  low: number;
  high: number;
}

interface Total {
  sum: number;
  count: number;
}

/** Repeatable random numbers from 0 up to 1 (the sfc32 generator). */
function random(seed: number): () => number {
  let [a, b, c, counter] = [0x9e3779b9, 0x243f6a88, seed | 0, 1];
  const next = () => {
    const out = (((a + b) | 0) + counter) | 0;
    counter = (counter + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = ((c << 21) | (c >>> 11)) + out;
    c |= 0;
    return (out >>> 0) / 2 ** 32;
  };
  // Close seeds start out alike. A few steps separate them.
  for (let i = 0; i < 20; i++) next();
  return next;
}

/** Totals per cluster, one list per stratum, in an order that doesn't depend on the rows'. */
function clusterTotals(rows: IntervalRow[]): Total[][] {
  if (rows.length === 0) throw new Error("an interval needs at least one row");
  const strata = new Map<string, Map<string, Total>>();
  const stratumOf = new Map<string, string>();
  for (const { cluster, stratum, value } of rows) {
    if (!Number.isFinite(value)) throw new Error("every value must be a finite number");
    if ((stratumOf.get(cluster) ?? stratum) !== stratum) {
      throw new Error(`cluster ${cluster} is in two strata, so it can't be drawn as a whole`);
    }
    stratumOf.set(cluster, stratum);
    const clusters = strata.get(stratum) ?? new Map<string, Total>();
    strata.set(stratum, clusters);
    const total = clusters.get(cluster) ?? { sum: 0, count: 0 };
    clusters.set(cluster, { sum: total.sum + value, count: total.count + 1 });
  }
  const inOrder = <T>(map: Map<string, T>) =>
    [...map].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, value]) => value);
  return inOrder(strata).map(inOrder);
}

/** The mean of every resample, from lowest to highest. */
export function resampledMeans(rows: IntervalRow[], opts: IntervalOptions = {}): Float64Array {
  const { resamples = 10_000, seed = 1 } = opts;
  const strata = clusterTotals(rows);
  const next = random(seed);
  const means = new Float64Array(resamples);
  for (let i = 0; i < resamples; i++) {
    let sum = 0;
    let count = 0;
    for (const clusters of strata) {
      for (let drawn = 0; drawn < clusters.length; drawn++) {
        const total = clusters[Math.floor(next() * clusters.length)] as Total;
        sum += total.sum;
        count += total.count;
      }
    }
    means[i] = sum / count;
  }
  return means.sort();
}

/** The mean over all rows, with its interval (95% unless `level` says otherwise). */
export function clusterInterval(rows: IntervalRow[], opts: IntervalOptions = {}): Interval {
  const { level = 0.95 } = opts;
  const totals = clusterTotals(rows).flat();
  const means = resampledMeans(rows, opts);
  // The cut is the same distance from both ends, so swapping two tools mirrors the interval. The
  // small addition stops 250 from being rounded down to 249.
  const cut = Math.floor((means.length * (1 - level)) / 2 + 1e-6);
  const [low, high] = [means[cut - 1], means[means.length - cut]];
  if (!(level > 0 && level < 1) || low === undefined || high === undefined) {
    throw new Error("too few resamples for this level");
  }
  const sum = totals.reduce((all, total) => all + total.sum, 0);
  const mean = sum / totals.reduce((all, total) => all + total.count, 0);
  // Adding 0 turns -0 into 0.
  return { mean: mean + 0, low: low + 0, high: high + 0 };
}

/** The mean of `a` minus `b`, where row i of both is the same message read by two tools. */
export function pairedInterval(
  a: IntervalRow[],
  b: IntervalRow[],
  opts: IntervalOptions = {},
): Interval {
  if (a.length !== b.length) throw new Error("paired rows must cover the same messages");
  const differences = a.map((row, i) => {
    const other = b[i];
    if (other?.cluster !== row.cluster || other.stratum !== row.stratum) {
      throw new Error(`paired rows must be in the same order; row ${i} differs`);
    }
    return { ...row, value: row.value - other.value };
  });
  return clusterInterval(differences, opts);
}

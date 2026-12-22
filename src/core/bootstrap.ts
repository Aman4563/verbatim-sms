/**
 * Percentile bootstrap intervals for messages that come in groups.
 *
 * Messages of one family share their wording, so a tool tends to get all of them right or all of
 * them wrong. Each resample therefore draws whole clusters, with replacement, as many as there are.
 * It does so within each stratum, so the number of payment families and other families never changes.
 * The number of messages can, if families differ in size.
 *
 * If all clusters of a stratum have the same outcome, resampling can't show how uncertain the mean is:
 * 40 families that are all right would give an interval from 100% to 100%. `noVariation` marks this,
 * and `bound` then replaces the interval.
 */
import type { Message } from "./types.ts";

/** Made by `intervalRows` only. */
export interface IntervalRow {
  readonly cluster: string;
  readonly stratum: string;
  /** 1 for right and 0 for wrong, or a share in between. */
  readonly value: number;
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
  /** In each stratum, every cluster had the same outcome. Report `bound`, not `low` and `high`. */
  noVariation: boolean;
  /** An exact bound from the number of clusters. Null if the outcomes varied. */
  bound: { low: number; high: number } | null;
}

/** Every row that `intervalRows` made. Copies and rows built by hand are not in it. */
const madeRows = new WeakSet<IntervalRow>();

function assertMade(rows: IntervalRow[]): void {
  if (!rows.every((row) => madeRows.has(row))) {
    throw new Error("rows must come from intervalRows, which chooses the strata");
  }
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
  assertMade(rows);
  return resample(rows, opts);
}

function resample(rows: IntervalRow[], opts: IntervalOptions): Float64Array {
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

/**
 * The most that the mean could lose if some clusters behave unlike the ones seen.
 *
 * In stratum i, let p be the true share of clusters with the outcome that all n of them showed. The
 * chance of seeing no other outcome is the product of p^n over the strata. If that is below 1 - level,
 * the shares are ruled out. Of those that remain, this finds the worst: the largest sum of
 * cost * (1 - p). With one stratum, p is (1 - level)^(1/n), the exact one-sided bound.
 *
 * It is never less cautious than putting all clusters in one stratum, because equal shares are among
 * those that remain.
 */
function worstLoss(strata: { clusters: number; cost: number }[], level: number): number {
  const costly = strata.filter(({ cost }) => cost > 0);
  if (costly.length === 0) return 0;
  // At the worst point every p is min(1, factor * clusters / cost). Search for the factor.
  const shares = (factor: number) =>
    costly.map(({ clusters, cost }) => Math.min(1, (factor * clusters) / cost));
  let [low, high] = [0, Math.max(...costly.map(({ clusters, cost }) => cost / clusters))];
  for (let i = 0; i < 100; i++) {
    const middle = (low + high) / 2;
    const chance = shares(middle).reduce(
      (all, share, at) => all * share ** (costly[at]?.clusters ?? 0),
      1,
    );
    if (chance < 1 - level) low = middle;
    else high = middle;
  }
  return shares(low).reduce((sum, share, at) => sum + (costly[at]?.cost ?? 0) * (1 - share), 0);
}

/**
 * The bound for outcomes that never varied, or null if they did. It counts the clusters of one stratum
 * as equal in size.
 */
function exactBound(
  strata: Total[][],
  mean: number,
  level: number,
  [least, most]: [number, number],
): Interval["bound"] {
  const outcomes = strata.map((clusters) => {
    const sum = clusters.reduce((all, total) => all + total.sum, 0);
    const count = clusters.reduce((all, total) => all + total.count, 0);
    const steady = clusters.every(
      (total) => Math.abs(total.sum / total.count - sum / count) < 1e-9,
    );
    return { clusters: clusters.length, sum, count, steady };
  });
  if (!outcomes.every(({ steady }) => steady)) return null;
  const messages = outcomes.reduce((all, { count }) => all + count, 0);
  // A cluster that behaves differently could have any value from the least to the most.
  const down = outcomes.map(({ clusters, sum, count }) => ({
    clusters,
    cost: (sum - least * count) / messages,
  }));
  const up = outcomes.map(({ clusters, sum, count }) => ({
    clusters,
    cost: (most * count - sum) / messages,
  }));
  return { low: mean - worstLoss(down, level), high: mean + worstLoss(up, level) };
}

function interval(rows: IntervalRow[], opts: IntervalOptions, range: [number, number]): Interval {
  const { level = 0.95 } = opts;
  if (rows.some(({ value }) => value < range[0] || value > range[1])) {
    throw new Error("every value must be a share from 0 to 1");
  }
  const strata = clusterTotals(rows);
  const totals = strata.flat();
  const means = resample(rows, opts);
  // The cut is the same distance from both ends, so swapping two tools mirrors the interval. The
  // small addition stops 250 from being rounded down to 249.
  const cut = Math.floor((means.length * (1 - level)) / 2 + 1e-6);
  const [low, high] = [means[cut - 1], means[means.length - cut]];
  if (!(level > 0 && level < 1) || low === undefined || high === undefined) {
    throw new Error("too few resamples for this level");
  }
  const sum = totals.reduce((all, total) => all + total.sum, 0);
  const mean = sum / totals.reduce((all, total) => all + total.count, 0);
  const bound = exactBound(strata, mean, level, range);
  // Adding 0 turns -0 into 0.
  return { mean: mean + 0, low: low + 0, high: high + 0, noVariation: bound !== null, bound };
}

/** The mean over all rows, with its interval (95% unless `level` says otherwise). */
export function clusterInterval(rows: IntervalRow[], opts: IntervalOptions = {}): Interval {
  assertMade(rows);
  return interval(rows, opts, [0, 1]);
}

/** The mean of `a` minus `b`, where row i of both is the same message read by two tools. */
export function pairedInterval(
  a: IntervalRow[],
  b: IntervalRow[],
  opts: IntervalOptions = {},
): Interval {
  assertMade(a);
  assertMade(b);
  if (a.length !== b.length) throw new Error("paired rows must cover the same messages");
  const differences = a.map((row, i) => {
    const other = b[i];
    if (other?.cluster !== row.cluster || other.stratum !== row.stratum) {
      throw new Error(`paired rows must be in the same order; row ${i} differs`);
    }
    return { ...row, value: row.value - other.value };
  });
  return interval(differences, opts, [-1, 1]);
}

/**
 * Rows for an interval by family or by bank. The caller doesn't choose strata, because the right ones
 * depend on the clusters. A family is either a payment or not, so the two kinds are drawn apart. A
 * bank has both, so all banks are drawn together. Rows from anywhere else are refused.
 */
export function intervalRows(
  items: { message: Message; value: number }[],
  by: "family" | "bank",
): IntervalRow[] {
  return items.map(({ message, value }) => {
    const kind = message.gold.direction === "none" ? "other" : "payment";
    const row: IntervalRow =
      by === "bank"
        ? { cluster: message.bank, stratum: "all", value }
        : { cluster: message.family, stratum: kind, value };
    madeRows.add(Object.freeze(row));
    return row;
  });
}

/**
 * Intervals for messages that come in groups.
 *
 * Messages of one family share their wording, so a tool tends to get all of them right or all of
 * them wrong. Families of one root are close translations of each other, so they count once too. What
 * counts is therefore the number of roots, not of families or messages.
 *
 * For one tool, an interval is the widest of three:
 * - a percentile bootstrap that redraws whole clusters within each stratum;
 * - the exact interval for a share, with one try per cluster;
 * - the exact bound in `worstLoss`, which matters if clusters differ much in size.
 * The bootstrap alone claims too much when nearly every cluster has the same outcome: 40 clusters
 * that are all right would give 100% to 100%.
 *
 * For the difference between two tools it is a Student's t interval on the differences per cluster,
 * and never narrower than the exact bound. In simulations, the bootstrap's lower end was too high up
 * to 4% of the time instead of 2.5%.
 */
import { shareInterval, studentReach } from "./distributions.ts";
import { isScored } from "./score.ts";
import type { Gold, Message } from "./types.ts";

/** Made by `intervalRows` only. */
export interface IntervalRow {
  /** The message's ID. */
  readonly id: string;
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
  /** The ends to report. */
  low: number;
  high: number;
  /** In each stratum, every cluster had the same outcome. */
  noVariation: boolean;
  /**
   * Only if there was no variation: the exact one-sided bound, for a sentence such as "at least
   * 92.8%". `low` and `high` are at least as wide.
   */
  bound: { low: number; high: number } | null;
}

/** One call of `intervalRows`: how it made its rows, and from which sets of messages. */
interface Call {
  by: "root" | "bank";
  splits: Set<string>;
}

/** Every row that `intervalRows` made. Copies and rows built by hand are not in it. */
const madeRows = new WeakMap<IntervalRow, Call>();

function callsOf(rows: IntervalRow[]): Set<Call> {
  return new Set(
    rows.map((row) => {
      const call = madeRows.get(row);
      if (!call) throw new Error("rows must come from intervalRows, which chooses the strata");
      return call;
    }),
  );
}

function assertOneWay(calls: Set<Call>): void {
  if (new Set([...calls].map(({ by }) => by)).size > 1) {
    throw new Error("rows by root and by bank can't be in one interval");
  }
}

function assertMade(rows: IntervalRow[]): void {
  const calls = callsOf(rows);
  assertOneWay(calls);
  // Only within one call are the roots of two sets compared.
  if (calls.size > 1 && new Set([...calls].flatMap(({ splits }) => [...splits])).size > 1) {
    throw new Error("rows from two sets of messages must come from one call of intervalRows");
  }
  if (new Set(rows.map(({ id }) => id)).size < rows.length) {
    throw new Error("a message is in the rows twice");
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
 * Let p be the chance that a cluster has the outcome it showed. The chance of seeing all of them is the
 * product of every p. If that is below 1 - level, those values are ruled out. Of the rest, this finds
 * the worst: the largest sum of cost * (1 - p), where a cluster's cost is its share of the messages
 * times how far its outcome could fall. With n clusters of one size, p is (1 - level)^(1/n).
 */
function worstLoss(costs: number[], level: number): number {
  const costly = costs.filter((cost) => cost > 0);
  if (costly.length === 0) return 0;
  // At the worst point every p is min(1, factor / cost). Search for the factor.
  let [low, high] = [0, Math.max(...costly)];
  for (let i = 0; i < 100; i++) {
    const middle = (low + high) / 2;
    const chance = costly.reduce((all, cost) => all * Math.min(1, middle / cost), 1);
    if (chance < 1 - level) low = middle;
    else high = middle;
  }
  return costly.reduce((sum, cost) => sum + Math.max(0, cost - low), 0);
}

interface Summary {
  strata: Total[][];
  clusters: number;
  count: number;
  mean: number;
  noVariation: boolean;
  exact: { low: number; high: number };
}

function summarise(rows: IntervalRow[], level: number, least: number): Summary {
  if (!(level > 0 && level < 1)) throw new Error("the level must be between 0 and 1");
  if (rows.some(({ value }) => value < least || value > 1)) {
    throw new Error("every value must be a share from 0 to 1");
  }
  const strata = clusterTotals(rows);
  const totals = strata.flat();
  const count = rows.length;
  const mean = totals.reduce((all, total) => all + total.sum, 0) / count;
  const noVariation = strata.every((clusters) => {
    const outcomes = clusters.map((total) => total.sum / total.count);
    return Math.max(...outcomes) - Math.min(...outcomes) < 1e-9;
  });
  const down = totals.map((total) => (total.sum - least * total.count) / count);
  const up = totals.map((total) => (total.count - total.sum) / count);
  const exact = { low: mean - worstLoss(down, level), high: mean + worstLoss(up, level) };
  return { strata, clusters: totals.length, count, mean, noVariation, exact };
}

function toInterval({ mean, noVariation, exact }: Summary, low: number, high: number): Interval {
  // Adding 0 turns -0 into 0.
  return {
    mean: mean + 0,
    low: low + 0,
    high: high + 0,
    noVariation,
    bound: noVariation ? { low: exact.low + 0, high: exact.high + 0 } : null,
  };
}

/** The mean over all rows, with its interval (95% unless `level` says otherwise). */
export function clusterInterval(rows: IntervalRow[], opts: IntervalOptions = {}): Interval {
  const { level = 0.95 } = opts;
  assertMade(rows);
  const summary = summarise(rows, level, 0);
  const means = resample(rows, opts);
  // The small addition stops 250 from being rounded down to 249.
  const cut = Math.floor((means.length * (1 - level)) / 2 + 1e-6);
  const [low, high] = [means[cut - 1], means[means.length - cut]];
  if (low === undefined || high === undefined) throw new Error("too few resamples for this level");
  const { mean, clusters, exact } = summary;
  const share = shareInterval(mean * clusters, clusters, level);
  return toInterval(
    summary,
    Math.max(0, Math.min(low, share[0], exact.low)),
    Math.min(1, Math.max(high, share[1], exact.high)),
  );
}

/** Standard error of the mean, from how clusters differ within their stratum. */
function standardError({ strata, count, mean }: Summary): number {
  const variance = strata.reduce((all, clusters) => {
    const apart = clusters.map((total) => total.sum - mean * total.count);
    const n = apart.length;
    // One cluster can't show how clusters differ, so its distance from the overall mean stands in.
    if (n === 1) return all + (apart[0] ?? 0) ** 2;
    const centre = apart.reduce((sum, value) => sum + value, 0) / n;
    return all + (n / (n - 1)) * apart.reduce((sum, value) => sum + (value - centre) ** 2, 0);
  }, 0);
  return Math.sqrt(variance) / count;
}

/**
 * The mean of `a` minus `b` over the same messages read by two tools, with its interval. Rows are
 * matched by message ID. Swapping the tools exactly negates the result.
 */
export function pairedInterval(
  a: IntervalRow[],
  b: IntervalRow[],
  opts: Pick<IntervalOptions, "level"> = {},
): Interval {
  const { level = 0.95 } = opts;
  assertMade(a);
  assertMade(b);
  assertOneWay(callsOf([...a, ...b]));
  const others = new Map(b.map((row) => [row.id, row]));
  if (a.length !== b.length || !a.every(({ id }) => others.has(id))) {
    throw new Error("paired rows must cover the same messages");
  }
  // One order for both ways round, so that sums come out the same.
  const differences = a
    .toSorted((x, y) => (x.id < y.id ? -1 : 1))
    .map((row) => {
      const other = others.get(row.id) as IntervalRow;
      if (other.cluster !== row.cluster || other.stratum !== row.stratum) {
        throw new Error(`message ${row.id} is not in the same root or bank in both`);
      }
      return { ...row, value: row.value - other.value };
    });
  const summary = summarise(differences, level, -1);
  const { mean, clusters, strata, exact } = summary;
  const reach = studentReach(Math.max(1, clusters - strata.length), level) * standardError(summary);
  return toInterval(
    summary,
    Math.max(-1, Math.min(mean - reach, exact.low)),
    Math.min(1, Math.max(mean + reach, exact.high)),
  );
}

/** What an interval needs to know of a message. The text isn't part of it. */
export type Grouped = Pick<
  Message,
  "id" | "split" | "root" | "bank" | "kind" | "tooFewPayments"
> & { gold: Pick<Gold, "direction"> };

/** One way to write a root: lowercase letters and digits, in parts joined by single hyphens. */
const ROOT_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Fail for "ATM" or "atm_out", because the same root written in two ways would count twice. */
export function assertRootName(root: string): void {
  if (!ROOT_NAME.test(root)) {
    throw new Error(`root "${root}" must be lowercase words joined by hyphens`);
  }
}

/**
 * Rows for an interval by root or by bank. There is no way to ask for families, because they would make
 * an interval too narrow. The caller doesn't choose strata, because the right ones depend on the
 * clusters. A root is either a payment or not, so the two kinds are drawn apart. A bank has both, so
 * all banks are drawn together. Rows from anywhere else are refused, and so are messages that have no
 * fair answer.
 */
export function intervalRows(
  items: { message: Grouped; value: number }[],
  by: "root" | "bank",
): IntervalRow[] {
  if (by !== "root" && by !== "bank") throw new Error('rows are made by "root" or "bank" only');
  const onlyPayments = items.every(({ message }) => message.gold.direction !== "none");
  if (onlyPayments && items.some(({ message }) => message.tooFewPayments)) {
    throw new Error("this set has too few independent payments for an interval");
  }
  const splitOf = new Map<string, string>();
  const call: Call = { by, splits: new Set(items.map(({ message }) => message.split)) };
  return items.map(({ message, value }) => {
    if (!isScored(message)) throw new Error(`message ${message.id} can't be scored`);
    if (by === "root") {
      if (typeof message.root !== "string" || message.root.trim() === "") {
        throw new Error(`message ${message.id} has no root`);
      }
      assertRootName(message.root);
      const split = splitOf.get(message.root) ?? message.split;
      if (split !== message.split) throw new Error(`root ${message.root} is in two sets`);
      splitOf.set(message.root, split);
    }
    const kind = message.gold.direction === "none" ? "other" : "payment";
    const row: IntervalRow =
      by === "bank"
        ? { id: message.id, cluster: message.bank, stratum: "all", value }
        : { id: message.id, cluster: message.root, stratum: kind, value };
    madeRows.set(Object.freeze(row), call);
    return row;
  });
}

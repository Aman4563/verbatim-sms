/**
 * Works out every figure of the report from what a run wrote down. It needs no tool, no model and no text, so CI can
 * repeat it. What it doesn't find is listed as missing: it never makes a set smaller.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import outsideCounts from "../../data/outside-sets.json" with { type: "json" };
import { type LabelState, labelStatus, type Status } from "../check/status.ts";
import {
  clusterInterval,
  type Grouped,
  type Interval,
  intervalRows,
  pairedInterval,
} from "../core/bootstrap.ts";
import { CHECKS, type Check } from "../core/checks.ts";
import type { FieldResult } from "../core/score.ts";
import { FIELDS, type Field, type Lang } from "../core/types.ts";
import { FEWEST_PAYMENT_ROOTS } from "../external/load.ts";
import type { Outcome } from "../external/outcomes.ts";
import { BANKS } from "../messages/values.ts";
import { type Candidate, gate, type Verdict } from "./gate.ts";
import {
  type BenchOutcome,
  type Counted,
  coreRight,
  countedOutcome,
  FAILURES,
  type Failure,
  lenientlyRight,
  rightBut,
} from "./outcomes.ts";
import { indexFile, MANIFEST, type Manifest, outcomeFile, readOutcomes } from "./run.ts";
import { RULES, type SenderRule, type SenderShape } from "./senders.ts";
import { CLOSED, type Indexed, loadDev, OPEN_SETS } from "./sets.ts";
import type { ToolInfo } from "./tools.ts";

type Label = Outcome["label"];

export interface SetResults {
  index: Indexed[];
  /** By tool. A tool that hasn't run isn't in it. */
  outcomes: Record<string, BenchOutcome[]>;
}

/** The label status of the public messages: of both parts, and of each alone. */
export interface Statuses {
  all: Status;
  both: Status;
  hi: Status;
}

export interface Results {
  manifest: Manifest;
  sets: Record<string, SetResults>;
  statuses: Statuses;
}

/** What is known about some messages read by one tool in one way. All numbers are counts of messages. */
export interface Tally {
  messages: number;
  payments: number;
  /** IDs without an outcome. The other counts leave them out, so no share may be made of those. */
  missing: string[];
  /** Late, without the one more try. */
  waiting: number;
  right: number;
  /** The payments among those. The others are right if the tool says that nothing was paid. */
  paymentsRight: number;
  /** How often the tool says that something was paid, in or out. */
  readAsPayment: number;
  /** Right in every field that the tool offered for the message. */
  rightOnOffered: number;
  /** The payments among those. */
  paymentsRightOnOffered: number;
  /** Of the payments that the tool takes for one, how many have this field right. */
  whenRead: Partial<Record<Field, number>>;
  withoutCounterparty: number;
  lenientCounterparty: number;
  /** Right with the sender exactly as sent, before the better-of-two sender rule. */
  rightAsSent: number;
  /** Right but for the counterparty, as sent. */
  withoutCounterpartyAsSent: number;
  /** Messages the second sender form turned from wrong to right. */
  rescued: number;
  /** Messages whose sender ends in -T, so the second form could apply. */
  endingSenders: number;
  /** Payments for which the tool didn't offer a field. If there are any, it can't be complete. */
  notOffered: Partial<Record<Field, number>>;
  /** Of the payments, except for the direction, which every message has. */
  fields: Partial<Record<Field, Record<FieldResult, number>>>;
  /** Messages without a payment that were read as one. */
  falsePayments: number;
  failures: Partial<Record<Failure, number>>;
  /** Null with outcomes missing, or with too few independent payments. */
  byRoot: Ends | null;
  byBank: Ends | null;
}

export interface Ends {
  low: number;
  high: number;
}

/** False payments of one kind, and how many of its messages have no outcome. */
export interface KindFalse {
  count: number;
  missing: number;
}

/** Rounded, so that another processor's last digits don't matter. */
const rounded = (value: number) => Math.round(value * 1e6) / 1e6 + 0;
const endsOf = ({ low, high }: Pick<Interval, "low" | "high">): Ends => ({
  low: rounded(low),
  high: rounded(high),
});

const paymentRoots = (items: Indexed[]) =>
  new Set(items.filter(({ payment }) => payment).map(({ root }) => root)).size;

const grouped = (set: string, item: Indexed): Grouped => ({
  id: item.id,
  split: set,
  root: item.root,
  bank: item.bank ?? "",
  kind: item.kind ?? "",
  // An interval draws payments and other messages apart, and asks for nothing more.
  gold: { direction: item.payment ? "debit" : "none" },
});

/** Whether the sender was tried in a second form, so that two readings must be there. */
const isRepeated = ({ sender }: Indexed) => sender === "-T" || sender === "bank-name";

interface Way {
  label: Label;
  withSender: boolean;
}

/** The outcome that counts for each message, or null where one is missing. */
export function countAll(items: Indexed[], outcomes: BenchOutcome[], way: Way) {
  const byId = Map.groupBy(
    outcomes.filter(
      ({ withSender, label }) => withSender === way.withSender && label === way.label,
    ),
    ({ id }) => id,
  );
  return items.map((item): { item: Indexed; all: BenchOutcome[]; counted: Counted | null } => {
    const own = byId.get(item.id) ?? [];
    const whole =
      !way.withSender || !isRepeated(item) || own.some(({ rule }) => rule !== undefined);
    return { item, all: own, counted: whole ? countedOutcome(own, item.payment) : null };
  });
}
type CountedItem = ReturnType<typeof countAll>[number];

/** Whether every field that the tool offers is right. */
export const isRightOnOffered = ({ fields }: BenchOutcome, payment: boolean) =>
  (payment ? FIELDS : (["direction"] as const)).every((field) =>
    ["right", "not-offered", undefined].includes(fields[field]),
  );

export function tally(set: string, items: CountedItem[], intervals: boolean): Tally {
  const found = items.flatMap(({ item, counted }) => (counted ? [{ item, ...counted }] : []));
  const count = (test: (one: (typeof found)[number]) => boolean) => found.filter(test).length;
  const missing = items.filter(({ counted }) => counted === null).map(({ item }) => item.id);
  const index = items.map(({ item }) => item);
  const paid = found.filter(({ item }) => item.payment);
  // A failure has a wrong direction, but it says nothing.
  const read = paid.filter(
    ({ outcome: { failed, fields: own } }) =>
      !failed && (own.direction === "right" || own.direction === "wrong"),
  );

  const notOffered: Tally["notOffered"] = {};
  const fields: Tally["fields"] = {};
  const whenRead: Tally["whenRead"] = {};
  for (const field of FIELDS) {
    const results = (field === "direction" ? found : paid).flatMap(
      ({ outcome }) => outcome.fields[field] ?? [],
    );
    if (results.length === 0) continue;
    const of = (result: FieldResult) => results.filter((one) => one === result).length;
    fields[field] = {
      right: of("right"),
      wrong: of("wrong"),
      missing: of("missing"),
      invented: of("invented"),
      "not-offered": of("not-offered"),
    };
    whenRead[field] = read.filter(({ outcome }) => outcome.fields[field] === "right").length;
    const without = paid.filter(({ outcome }) => outcome.fields[field] === "not-offered").length;
    if (without > 0) notOffered[field] = without;
  }
  const failures: Tally["failures"] = {};
  for (const failure of FAILURES) {
    // Over every reading, not only the one that counts, so a failure the second form hid still counts.
    const n = items.reduce(
      (sum, { all }) => sum + all.filter((o) => o.failure === failure).length,
      0,
    );
    if (n > 0) failures[failure] = n;
  }

  const enough = intervals && missing.length === 0 && paymentRoots(index) >= FEWEST_PAYMENT_ROOTS;
  const interval = (by: "root" | "bank") =>
    endsOf(
      clusterInterval(
        intervalRows(
          found.map(({ item, outcome }) => ({
            message: grouped(set, item),
            value: outcome.right ? 1 : 0,
          })),
          by,
        ),
      ),
    );
  return {
    messages: items.length,
    payments: index.filter(({ payment }) => payment).length,
    missing,
    waiting: count(({ waiting }) => waiting),
    right: count(({ outcome }) => outcome.right),
    paymentsRight: count(({ item, outcome }) => item.payment && outcome.right),
    readAsPayment:
      read.length +
      count(({ item, outcome }) => !item.payment && outcome.fields.direction === "invented"),
    rightOnOffered: count(({ item, outcome }) => isRightOnOffered(outcome, item.payment)),
    paymentsRightOnOffered: count(
      ({ item, outcome }) => item.payment && isRightOnOffered(outcome, true),
    ),
    whenRead,
    withoutCounterparty: count(({ item, outcome }) => rightBut(outcome, item.payment)),
    lenientCounterparty: count(({ item, outcome }) => lenientlyRight(outcome, item.payment)),
    rightAsSent: count(({ asSent }) => asSent.right),
    withoutCounterpartyAsSent: count(({ item, asSent }) => rightBut(asSent, item.payment)),
    rescued: count(({ madeRight }) => madeRight),
    endingSenders: index.filter(({ sender }) => sender === "-T").length,
    notOffered,
    fields,
    falsePayments: count(
      ({ item, outcome }) => !item.payment && outcome.fields.direction === "invented",
    ),
    failures,
    byRoot: enough ? interval("root") : null,
    byBank: enough && index.every(({ bank }) => bank !== undefined) ? interval("bank") : null,
  };
}

export interface BothTallies {
  withSender: Tally;
  withoutSender: Tally;
}

/** How often each rule for senders was used, and what it did. */
export type RuleCounts = Record<
  SenderRule,
  { repeated: number; changed: number; madeRight: number }
>;

export interface CheckCounts {
  /** Answers with a wrong or invented value, and how many of them at least one check doubted. */
  wrong: number;
  caught: number;
  /** Answers without one, and how many of them were doubted for nothing. */
  right: number;
  doubted: number;
  byCheck: Record<Check, { caught: number; doubted: number }>;
}

export interface ToolResult {
  /** By part of the set, such as a language. */
  parts: Record<string, BothTallies>;
  /** How many banks these messages name: those that the tool knows by their sender, and all others. */
  banksHere?: { known: number; others: number };
  /** The whole set by the publisher's labels, if we changed any. */
  published?: BothTallies;
  /** Messages without a payment that were read as one, by the kind of message. */
  falseByKind?: Record<
    string,
    { messages: number; withSender: KindFalse; withoutSender: KindFalse }
  >;
}

/** What says something about a tool's run over a whole set, not about how right it was. */
export interface RunFacts {
  rules: RuleCounts;
  /** Messages with a reading that failed by the time limit, and what the one more try did. */
  late: { messages: number; again: number; stillLate: number; waiting: number };
  checks: { withSender: CheckCounts; withoutSender: CheckCounts };
  /** Answers with a note that we count, and how many of those messages were right. */
  marks: Record<string, Record<"withSender" | "withoutSender", { answers: number; right: number }>>;
}

export interface Difference {
  /** The highest tool with all fields and all outcomes. */
  leader: string;
  part: string;
  tools: Record<
    string,
    { difference: number; interval: Ends; clear: boolean; complete: boolean } | { missing: number }
  >;
}

export interface GroupResult {
  messages: number;
  wordings: number;
  roots: number;
  paymentRoots: number;
  /** The interval that a tool would get that reads everything in the main part right. */
  perfect: Ends | null;
  tools: Record<string, ToolResult>;
  differences: Difference | null;
}

export interface SetResult {
  messages: number;
  payments: number;
  leftOut: number;
  labels: LabelState | "publisher" | "sealed";
  /** The senders by their form. */
  senders: Record<string, number>;
  /** Messages that a tool's own examples informed. */
  informedBy: Record<string, number>;
  /** "all", and for the closed set also those without a public counterpart. */
  groups: Record<string, GroupResult>;
  /** Closed-set wordings close to a public one, which are counted but never joined to it. */
  closeToPublic: number;
  runs: Record<string, RunFacts>;
}

export interface Summary {
  gate: Verdict;
  tools: ToolInfo[];
  sets: Record<string, SetResult>;
  /** Everything that should be there and isn't: IDs, or "all". */
  missing: { set: string; tool: string; ids: string[] | "all" }[];
}

export const MAIN_PART = "en-hinglish";
/** The banks that a tool knows, and all others, among the messages of the main part. */
export const MAIN_KNOWN = "en-hinglish-known-banks";
export const MAIN_OTHERS = "en-hinglish-other-banks";
/** No page gives an interval for these, and each one takes a while. */
const COUNTS_ONLY: ReadonlySet<string> = new Set([MAIN_KNOWN, MAIN_OTHERS]);
export const UNLIKE_PUBLIC = "without-public-counterpart";
const isOwn = (set: string) => set === "dev" || set === CLOSED;
const KNOWN_NAMES = new Set(BANKS.map(({ name }) => name));

/** The parts of a set that get figures of their own. */
function partsOf(set: string, index: Indexed[], tool: ToolInfo): Record<string, Indexed[]> {
  const inLangs = (...langs: Lang[]) => index.filter(({ lang }) => langs.includes(lang));
  if (!isOwn(set)) {
    return {
      all: index,
      payments: index.filter(({ payment }) => payment),
      others: index.filter(({ payment }) => !payment),
    };
  }
  const { knownBanks } = tool;
  const main = inLangs("en", "hinglish");
  const from = (items: Indexed[], isKnown: boolean) =>
    items.filter(
      ({ bank = "" }) => KNOWN_NAMES.has(bank) && knownBanks?.includes(bank) === isKnown,
    );
  return {
    [MAIN_PART]: main,
    all: index,
    en: inLangs("en"),
    hinglish: inLangs("hinglish"),
    hi: inLangs("hi"),
    ...(knownBanks === null
      ? {}
      : {
          "known-banks": from(index, true),
          "other-banks": from(index, false),
          [MAIN_KNOWN]: from(main, true),
          [MAIN_OTHERS]: from(main, false),
        }),
  };
}

const bothWays = <T>(of: (withSender: boolean) => T) => ({
  withSender: of(true),
  withoutSender: of(false),
});

function toolResult(
  set: string,
  index: Indexed[],
  tool: ToolInfo,
  outcomes: BenchOutcome[],
  { labels, intervals }: { labels: Label[]; intervals: boolean },
): ToolResult {
  const tallies = (items: Indexed[], label: Label, wanted = intervals) =>
    bothWays((withSender) => tally(set, countAll(items, outcomes, { label, withSender }), wanted));
  const itemsOf = partsOf(set, index, tool);
  const parts = Object.fromEntries(
    Object.entries(itemsOf).map(([name, items]) => [
      name,
      tallies(items, "guide", intervals && !COUNTS_ONLY.has(name)),
    ]),
  );
  const banksIn = (part: string) => new Set(itemsOf[part]?.map(({ bank }) => bank)).size;
  const others = Map.groupBy(
    index.filter(({ payment }) => !payment),
    ({ kind = "" }) => kind,
  );
  const kindFalse = ({ falsePayments, missing }: Tally): KindFalse => ({
    count: falsePayments,
    missing: missing.length,
  });
  const falseByKind = Object.fromEntries(
    [...others].map(([kind, items]) => {
      const { withSender, withoutSender } = tallies(items, "guide");
      return [
        kind,
        {
          messages: items.length,
          withSender: kindFalse(withSender),
          withoutSender: kindFalse(withoutSender),
        },
      ];
    }),
  );
  return {
    parts,
    ...(itemsOf["known-banks"]
      ? { banksHere: { known: banksIn("known-banks"), others: banksIn("other-banks") } }
      : {}),
    ...(labels.includes("published") ? { published: tallies(index, "published") } : {}),
    ...(isOwn(set) ? { falseByKind } : {}),
  };
}

function checkCounts(items: CountedItem[]): CheckCounts {
  const looked = items.flatMap(({ counted }) => (counted?.outcome.checked ? counted.outcome : []));
  const hasWrong = ({ fields }: BenchOutcome) =>
    Object.values(fields).some((result) => result === "wrong" || result === "invented");
  const wrong = looked.filter(hasWrong);
  const right = looked.filter((outcome) => !hasWrong(outcome));
  const doubted = (list: BenchOutcome[], check?: Check) =>
    list.filter(({ doubts = [] }) => (check ? doubts.includes(check) : doubts.length > 0)).length;
  return {
    wrong: wrong.length,
    caught: doubted(wrong),
    right: right.length,
    doubted: doubted(right),
    byCheck: Object.fromEntries(
      CHECKS.map((check) => [
        check,
        { caught: doubted(wrong, check), doubted: doubted(right, check) },
      ]),
    ) as CheckCounts["byCheck"],
  };
}

export function runFacts(index: Indexed[], tool: ToolInfo, outcomes: BenchOutcome[]): RunFacts {
  const counted = bothWays((withSender) =>
    countAll(index, outcomes, { label: "guide", withSender }),
  );
  const ruleCounts = (rule: SenderRule) => {
    const shape = rule === "ending" ? "-T" : "bank-name";
    const own = counted.withSender.flatMap(({ item, counted: one }) =>
      one !== null && item.sender === shape ? [one] : [],
    );
    return {
      repeated: own.length,
      changed: own.filter(({ helped }) => helped === rule).length,
      madeRight: own.filter(({ madeRight }) => madeRight).length,
    };
  };
  const late = [...Map.groupBy(outcomes, ({ id }) => id).values()].filter((own) =>
    own.some(({ failure }) => failure === "late"),
  );
  const seconds = late.filter((own) => own.some(({ again }) => again));
  const markCounts = (items: CountedItem[], mark: string) => {
    const own = items.flatMap(({ counted: one }) =>
      one?.outcome.marks?.includes(mark) ? one.outcome : [],
    );
    return { answers: own.length, right: own.filter(({ right }) => right).length };
  };
  return {
    rules: Object.fromEntries(RULES.map((rule) => [rule, ruleCounts(rule)])) as RuleCounts,
    late: {
      messages: late.length,
      again: seconds.length,
      stillLate: seconds.filter((own) =>
        own.some(({ again, failure }) => again && failure === "late"),
      ).length,
      waiting: late.length - seconds.length,
    },
    checks: bothWays((withSender) =>
      checkCounts(withSender ? counted.withSender : counted.withoutSender),
    ),
    marks: Object.fromEntries(
      Object.values(tool.marks ?? {}).map((mark) => [
        mark,
        {
          withSender: markCounts(counted.withSender, mark),
          withoutSender: markCounts(counted.withoutSender, mark),
        },
      ]),
    ),
  };
}

const canBeComplete = ({ notOffered }: Tally) => Object.keys(notOffered).length === 0;

/** Each tool against the highest one, on the same messages with their sender. */
export function differencesFrom(
  set: string,
  index: Indexed[],
  tools: ToolInfo[],
  outcomes: Record<string, BenchOutcome[]>,
  part = MAIN_PART,
): Difference | null {
  const rows = tools.map(({ id }) => {
    const items = countAll(index, outcomes[id] ?? [], { label: "guide", withSender: true });
    return { id, items, tally: tally(set, items, false) };
  });
  const whole = rows.filter(({ tally: own }) => own.missing.length === 0 && canBeComplete(own));
  if (whole.length === 0 || paymentRoots(index) < FEWEST_PAYMENT_ROOTS) return null;
  const leader = whole.reduce((a, b) => (b.tally.right > a.tally.right ? b : a));
  const valued = (items: CountedItem[]) =>
    items.map(({ item, counted }) => ({
      message: grouped(set, item),
      value: counted?.outcome.right ? 1 : 0,
    }));
  const leading = intervalRows(valued(leader.items), "root");
  return {
    leader: leader.id,
    part,
    tools: Object.fromEntries(
      rows
        .filter(({ id }) => id !== leader.id)
        .map(({ id, items, tally: own }) => {
          const { missing } = own;
          if (missing.length > 0) return [id, { missing: missing.length }];
          const interval = pairedInterval(intervalRows(valued(items), "root"), leading);
          const clear = interval.low > 0 || interval.high < 0;
          const complete = canBeComplete(own);
          return [
            id,
            { difference: rounded(interval.mean), interval: endsOf(interval), clear, complete },
          ];
        }),
    ),
  };
}

function groupResult(
  set: string,
  index: Indexed[],
  tools: ToolInfo[],
  outcomes: Record<string, BenchOutcome[]>,
  labels: Label[],
  intervals: boolean,
): GroupResult {
  const main = partsOf(set, index, { knownBanks: null } as ToolInfo)[MAIN_PART] ?? [];
  const enough = intervals && paymentRoots(main) >= FEWEST_PAYMENT_ROOTS;
  const all = main.map((item) => ({ message: grouped(set, item), value: 1 }));
  return {
    messages: index.length,
    wordings: new Set(index.map(({ family }) => family)).size,
    roots: new Set(index.map(({ root }) => root)).size,
    paymentRoots: paymentRoots(index),
    perfect: enough ? endsOf(clusterInterval(intervalRows(all, "root"))) : null,
    tools: Object.fromEntries(
      tools.map((tool) => [
        tool.id,
        toolResult(set, index, tool, outcomes[tool.id] ?? [], { labels, intervals }),
      ]),
    ),
    differences: enough ? differencesFrom(set, main, tools, outcomes) : null,
  };
}

const tallyUp = (values: string[]): Record<string, number> =>
  Object.fromEntries(
    [...Map.groupBy(values, (value) => value)]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([value, all]) => [value, all.length]),
  );

/** `planned` is for tests with made-up tools. Otherwise the rule waits for the models that it names itself. */
export function summarise(
  { manifest, sets, statuses }: Results,
  planned?: readonly string[],
): Summary {
  const missing: Summary["missing"] = [];
  const results: Record<string, SetResult> = {};
  const expected = [...OPEN_SETS, ...(manifest.sets[CLOSED] ? [CLOSED] : [])];
  for (const name of expected) {
    const set = sets[name];
    const about = manifest.sets[name];
    if (set === undefined || about === undefined) {
      for (const { id } of manifest.tools) missing.push({ set: name, tool: id, ids: "all" });
      continue;
    }
    const { index, outcomes } = set;
    const tools = manifest.tools.filter(({ id }) => about.tools.includes(id));
    // For other people's sets the number of independent payments decides for the whole set.
    const intervals = paymentRoots(index) >= FEWEST_PAYMENT_ROOTS;
    const groups: Record<string, Indexed[]> = { all: index };
    if (name === CLOSED) groups[UNLIKE_PUBLIC] = index.filter(({ likePublic }) => !likePublic);
    results[name] = {
      messages: index.length,
      payments: index.filter(({ payment }) => payment).length,
      leftOut: about.leftOut,
      labels: name === "dev" ? statuses.all.state : name === CLOSED ? "sealed" : "publisher",
      senders: tallyUp(index.map(({ sender }) => sender)),
      informedBy: tallyUp(index.flatMap(({ informedBy = [] }) => informedBy)),
      closeToPublic: new Set(index.filter((i) => i.closeToPublic).map((i) => i.family)).size,
      groups: Object.fromEntries(
        Object.entries(groups).map(([group, items]) => [
          group,
          groupResult(name, items, tools, outcomes, about.labels, intervals),
        ]),
      ),
      runs: Object.fromEntries(
        tools.map((tool) => [tool.id, runFacts(index, tool, outcomes[tool.id] ?? [])]),
      ),
    };
    for (const { id } of tools) {
      const lacking = new Set(
        about.labels.flatMap((label) =>
          [true, false].flatMap((withSender) =>
            countAll(index, outcomes[id] ?? [], { label, withSender })
              .filter(({ counted }) => counted === null)
              .map(({ item }) => item.id),
          ),
        ),
      );
      if (lacking.size === 0) continue;
      missing.push({
        set: name,
        tool: id,
        ids:
          lacking.size === index.length
            ? "all"
            : index.map((i) => i.id).filter((i) => lacking.has(i)),
      });
    }
  }
  return {
    gate: gate(candidates(manifest.tools, results.dev), statuses.both.state, planned),
    tools: manifest.tools,
    sets: results,
    missing,
  };
}

/** What the rule looks at: the public messages in English and Hinglish, with their sender. */
function candidates(tools: ToolInfo[], dev: SetResult | undefined): Candidate[] {
  return tools.map((tool) => {
    const own = dev?.groups.all?.tools[tool.id]?.parts[MAIN_PART]?.withSender;
    return {
      tool,
      right: own?.right ?? 0,
      withoutCounterparty: own?.withoutCounterparty ?? 0,
      rightAsSent: own?.rightAsSent ?? 0,
      withoutCounterpartyAsSent: own?.withoutCounterpartyAsSent ?? 0,
      total: own?.messages ?? 0,
      missing: own?.missing.length ?? 0,
      waiting: own?.waiting ?? 0,
      interval: own?.byRoot ?? null,
    };
  });
}

function readIndex(path: string): Indexed[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as Indexed);
}

/**
 * What a tool leaves out of some answers by its own documentation, although it offers it in others. By its readme omoi only
 * counts credits, so it gives no value for one. For a payment that came back it gives no name.
 */
const LEAVES_OUT: Record<string, Field[][]> = {
  omoi: [["counterparty"], ["amountPaise", "counterparty"]],
};

/** Fail if the outcomes are of other messages, another version or not of this set at all. */
export function assertBelongs(
  manifest: Manifest,
  name: string,
  tool: ToolInfo,
  index: Indexed[],
  outcomes: BenchOutcome[],
): void {
  const where = `the outcomes of ${tool.id} on ${name}`;
  if (manifest.runs[name]?.[tool.id]?.messages !== manifest.sets[name]?.messages) {
    throw new Error(`${where} belong to other messages or labels: run it again`);
  }
  const items = new Map(index.map((item) => [item.id, item]));
  const wantedShape: Record<SenderRule, SenderShape> = { ending: "-T", "bank-name": "bank-name" };
  const seen = new Set<string>();
  // The first reading of each sender form, to check that a second try really follows a late one.
  const firsts = new Map<string, BenchOutcome>();
  const key = ({ id, withSender, rule, label }: BenchOutcome) =>
    JSON.stringify([id, withSender, rule, label]);
  for (const outcome of outcomes) {
    const { id, again } = outcome;
    if (outcome.tool !== tool.id || outcome.version !== tool.version) {
      throw new Error(`${where} are of another tool or version`);
    }
    const item = items.get(id);
    if (item === undefined) throw new Error(`${where} hold a message that isn't in the set`);
    const full = JSON.stringify([id, outcome.withSender, outcome.rule, outcome.label, again]);
    if (seen.has(full)) throw new Error(`${where} hold a message twice`);
    seen.add(full);
    // Whether it was read right follows from the fields, so an edited `right` is caught. For the guide label the
    // set's own payment settles which fields count; for the publisher's label only the direction can be checked
    // here, because the published labels aren't in the index.
    const rightByFields =
      outcome.label === "guide"
        ? coreRight(outcome.fields, item.payment)
        : outcome.fields.direction === "right";
    if (
      outcome.label === "guide" ? outcome.right !== rightByFields : outcome.right && !rightByFields
    ) {
      throw new Error(`${where} say a reading is right that its fields don't bear out`);
    }
    // A field is "not-offered" if the tool never offers it, or leaves it out of such an answer. So an edited one is
    // caught.
    const gaps = FIELDS.filter((field) => outcome.fields[field] === "not-offered");
    const never = FIELDS.filter((field) => !tool.offered.includes(field) && outcome.fields[field]);
    const less = gaps.filter((field) => tool.offered.includes(field));
    const isDocumented = [[], ...(LEAVES_OUT[tool.id] ?? [])].some(
      (fields) => fields.join() === less.join(),
    );
    if (!never.every((field) => gaps.includes(field)) || !isDocumented) {
      throw new Error(`${where} don't match the fields the tool offers`);
    }
    // A second sender form may only be named for a sender that has it, and only with the sender.
    if (outcome.rule !== undefined) {
      if (!outcome.withSender || item.sender !== wantedShape[outcome.rule]) {
        throw new Error(`${where} name a sender rule that doesn't fit the sender`);
      }
    }
    if (again !== true) firsts.set(key(outcome), outcome);
  }
  // A one-more-try reading must follow a first reading of the same form that was late.
  for (const outcome of outcomes) {
    if (outcome.again !== true) continue;
    const first = firsts.get(key(outcome));
    if (first === undefined || first.failure !== "late") {
      throw new Error(`${where} hold a second try for a reading that wasn't late`);
    }
  }
}

/** Fail if the messages aren't the ones that were counted and published before any tool ran. */
function assertSet(name: string, index: Indexed[], manifest: Manifest, root?: string): void {
  if (manifest.sets[name]?.count !== index.length) {
    throw new Error(`the index of ${name} doesn't have the number of messages of the run`);
  }
  if (name === "dev") {
    const dev = loadDev(root === undefined ? {} : { root });
    if (
      dev.mark !== manifest.sets.dev?.messages ||
      JSON.stringify(dev.index) !== JSON.stringify(index)
    ) {
      throw new Error(
        "the public messages or their labels have changed since the run: run it again",
      );
    }
  }
  if (Object.hasOwn(outsideCounts, name)) {
    const counts = outsideCounts[name as keyof typeof outsideCounts];
    const same =
      counts.messages === index.length &&
      counts.payments === index.filter(({ payment }) => payment).length &&
      counts.roots.all === new Set(index.map((item) => item.root)).size &&
      counts.roots.payments === paymentRoots(index);
    if (!same) throw new Error(`the index of ${name} doesn't fit data/outside-sets.json`);
  }
}

export const hasResults = (out: string): boolean => existsSync(join(out, MANIFEST));

export function loadResults(out: string, root?: string): Results {
  const manifest = JSON.parse(readFileSync(join(out, MANIFEST), "utf8")) as Manifest;
  const commons = new Set<string>();
  const codeByTool = new Map<string, string>();
  const sets: Results["sets"] = {};
  for (const [name, { tools }] of Object.entries(manifest.sets)) {
    const index = readIndex(join(out, indexFile(name)));
    assertSet(name, index, manifest, root);
    const outcomes: SetResults["outcomes"] = {};
    for (const tool of manifest.tools) {
      if (!tools.includes(tool.id) || !existsSync(join(out, outcomeFile(name, tool.id)))) continue;
      const run = manifest.runs[name]?.[tool.id];
      const path = join(out, outcomeFile(name, tool.id));
      const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
      if (run === undefined || run.digest !== digest) {
        throw new Error(`the outcomes of ${tool.id} on ${name} were changed after the run`);
      }
      commons.add(run.common);
      const seenCode = codeByTool.get(tool.id);
      if (seenCode !== undefined && seenCode !== run.code) {
        throw new Error(`${tool.id} was run with different code on different sets: run them again`);
      }
      codeByTool.set(tool.id, run.code);
      const own = readOutcomes(out, name, tool.id);
      assertBelongs(manifest, name, tool, index, own);
      outcomes[tool.id] = own;
    }
    sets[name] = { index, outcomes };
  }
  if (commons.size > 1) {
    throw new Error(
      "the results were made with different versions of the scoring code: run them again",
    );
  }
  const places = root === undefined ? {} : { root };
  return {
    manifest,
    sets,
    statuses: {
      all: labelStatus("dev", places),
      both: labelStatus("dev", { ...places, langs: ["en", "hinglish"] }),
      hi: labelStatus("dev", { ...places, langs: ["hi"] }),
    },
  };
}

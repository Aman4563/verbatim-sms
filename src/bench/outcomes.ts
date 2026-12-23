/**
 * What a run writes down about each reading: which fields were right, and never a text or a value. A reason or
 * a note from a tool could quote the message, so only words from the lists here are kept.
 */
import { CHECKS, type Check, runChecks } from "../core/checks.ts";
import { type FieldResult, lenientCounterparty } from "../core/score.ts";
import { FIELDS, type Field, type Message, type Reading } from "../core/types.ts";
import { type OutsideMessage, publishedGold } from "../external/map.ts";
import { type Outcome, outcomeOf, outcomesFile } from "../external/outcomes.ts";
import { RULES, type SenderRule } from "./senders.ts";

export const FAILURES = ["late", "silent", "crashed", "threw", "other"] as const;
/**
 * "late" is the limit of 2 seconds, which a busy computer can cause. "silent" is a container that said nothing for
 * a minute, although it stops a message itself after 2 seconds.
 */
export type Failure = (typeof FAILURES)[number];

export interface BenchOutcome extends Outcome {
  version: string;
  /** The sender was changed by this rule. */
  rule?: SenderRule;
  /** The one more try of a reading that was late. */
  again?: true;
  failure?: Failure;
  /** The name is wrong, but one name contains the other. */
  lenient?: true;
  /** At least one of the code checks had something to look at. */
  checked?: true;
  /** The checks that failed. */
  doubts?: Check[];
  /** Notes of the tool that we count, by our word for them. */
  marks?: string[];
}

export function failureOf(reason: string): Failure {
  if (reason === "gave no answer in 2 seconds") return "late";
  if (reason.startsWith("gave no answer in ")) return "silent";
  if (reason === "crashed") return "crashed";
  return reason.startsWith("threw ") ? "threw" : "other";
}

export interface Run {
  tool: string;
  version: string;
  withSender: boolean;
  reading: Reading;
  label?: Outcome["label"];
  rule?: SenderRule;
  again?: true;
  /** Our word for each note of the tool that is counted. */
  marks?: Readonly<Record<string, string>>;
}

export function benchOutcome(message: Message | OutsideMessage, run: Run): BenchOutcome {
  const { reading, version, rule, again, marks = {} } = run;
  const outcome = outcomeOf(message, run);
  const gold =
    outcome.label === "published" ? publishedGold(message as OutsideMessage) : message.gold;
  const looked = runChecks(message.text, reading).filter(({ result }) => result !== "skipped");
  const doubts = looked.filter(({ result }) => result === "failed").map(({ check }) => check);
  const mark = Object.entries(marks).flatMap(([note, word]) => (reading.note === note ? word : []));
  const lenient =
    outcome.fields.counterparty === "wrong" && lenientCounterparty(gold, reading) === "right";
  return {
    ...outcome,
    version,
    ...(rule === undefined ? {} : { rule }),
    ...(again === undefined ? {} : { again }),
    ...(reading.failed === undefined ? {} : { failure: failureOf(reading.failed) }),
    ...(lenient ? { lenient } : {}),
    ...(looked.length > 0 ? { checked: true as const } : {}),
    ...(doubts.length > 0 ? { doubts } : {}),
    ...(mark.length > 0 ? { marks: mark } : {}),
  };
}

const optional = (value: unknown, test: (value: unknown) => boolean) =>
  value === undefined || test(value);
const oneOf = (list: readonly unknown[]) => (value: unknown) => list.includes(value);
const listOf = (test: (value: unknown) => boolean) => (value: unknown) =>
  Array.isArray(value) && value.length > 0 && value.every(test);
const isTrue = (value: unknown) => value === true;
const isWord = (value: unknown) => typeof value === "string" && /^[a-z]+(?:-[a-z]+)*$/.test(value);
const isVersion = (value: unknown) =>
  typeof value === "string" && /^[\w.+-]{1,40}(?: \([\w.+-]{1,40}\))?$/.test(value);

/** One line per outcome. Anything that isn't part of one is refused. */
export function benchFile(outcomes: BenchOutcome[]): string {
  return outcomes
    .map((outcome) => {
      const { version, rule, again, failure, lenient, checked, doubts, marks, ...base } = outcome;
      const { id, tool, withSender, label, failed, right, fields, ...unknown } = base;
      const allowed =
        Object.keys(unknown).length === 0 &&
        isVersion(version) &&
        (failed !== true || oneOf(FAILURES)(failure)) &&
        optional(rule, oneOf(RULES)) &&
        optional(again, isTrue) &&
        optional(failure, oneOf(FAILURES)) &&
        optional(lenient, isTrue) &&
        optional(checked, isTrue) &&
        optional(doubts, listOf(oneOf(CHECKS))) &&
        optional(marks, listOf(isWord));
      if (!allowed) throw new Error("an outcome may hold only IDs and results");
      const checkedBase = JSON.parse(outcomesFile([base])) as Outcome;
      const extras = { version, rule, again, failure, lenient, checked, doubts, marks };
      return `${JSON.stringify({ ...checkedBase, ...extras })}\n`;
    })
    .join("");
}

export function readBench(file: string): BenchOutcome[] {
  const outcomes = file
    .split("\n")
    .filter((line) => line !== "")
    .map((line) => JSON.parse(line) as BenchOutcome);
  benchFile(outcomes);
  return outcomes;
}

/** Whether a payment, or a message without one, was read right apart from the counterparty. */
export function rightBut(outcome: BenchOutcome, payment: boolean): boolean {
  const { direction, amountPaise, accountTail } = outcome.fields;
  if (!payment) return outcome.right;
  return direction === "right" && amountPaise === "right" && accountTail === "right";
}

/** The same, if a longer or shorter name also counts. */
export const lenientlyRight = (outcome: BenchOutcome, payment: boolean): boolean =>
  outcome.right || (outcome.lenient === true && rightBut(outcome, payment));

/** From the most to the least important. Without a payment only the direction counts. */
function rank(outcome: BenchOutcome, payment: boolean): number[] {
  const { right, fields } = outcome;
  if (!payment) return [Number(right)];
  const rights = Object.values(fields).filter((result) => result === "right").length;
  const direction = Number(fields.direction === "right");
  return [Number(right), Number(lenientlyRight(outcome, payment)), direction, rights];
}

function isBetter(a: number[], b: number[]): boolean {
  const at = a.findIndex((value, i) => value !== b[i]);
  return at >= 0 && (a[at] ?? 0) > (b[at] ?? 0);
}

export interface Counted {
  outcome: BenchOutcome;
  /** The rule whose changed sender gave the better reading. */
  helped: SenderRule | null;
  /** The message counts as right only because of it. */
  madeRight: boolean;
  /** One of its readings was late and hasn't had its one more try. */
  waiting: boolean;
  /** The reading with the sender exactly as sent (its one more try applied), for the as-sent score. */
  asSent: BenchOutcome;
}

/**
 * The outcome that counts, of all readings of one message by one tool in one way (with or without its sender)
 * against one label. A whole reading counts, never fields of two. On a tie it is the one with the sender as given.
 */
export function countedOutcome(outcomes: BenchOutcome[], payment: boolean): Counted | null {
  const last = (rule: SenderRule | undefined) => {
    const own = outcomes.filter((outcome) => outcome.rule === rule);
    return own.find(({ again }) => again) ?? own[0];
  };
  const given = last(undefined);
  if (given === undefined) return null;
  let picked = given;
  for (const rule of RULES) {
    const other = last(rule);
    if (other && isBetter(rank(other, payment), rank(picked, payment))) picked = other;
  }
  const waiting = [undefined, ...RULES].some((rule) => {
    const outcome = last(rule);
    return outcome?.failure === "late" && outcome.again === undefined;
  });
  const helped = picked.rule ?? null;
  return {
    outcome: picked,
    asSent: given,
    helped,
    madeRight: picked.right && !given.right,
    waiting,
  };
}

/**
 * Whether a message was read right, worked out from the field results alone, so that a hand-edited `right`
 * can't lie. For a payment all four fields must be right; otherwise only the direction.
 */
export function coreRight(fields: Partial<Record<Field, FieldResult>>, payment: boolean): boolean {
  const counted = payment ? FIELDS : (["direction"] as const);
  return counted.every((field) => fields[field] === "right");
}

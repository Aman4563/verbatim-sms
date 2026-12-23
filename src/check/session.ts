/** What the lines of the file add up to, and which lines an answer adds. */
import { nameKey } from "../core/normalise.ts";
import type { Gold } from "../core/types.ts";
import { fixFrom, sameLabel } from "./fix.ts";
import {
  askOf,
  blocksOf,
  currentChecks,
  type Item,
  isHindi,
  nextItem,
  repeatOf,
  type Source,
  screens,
} from "./queue.ts";
import type { Check, Draft, Line, Shown, ToCheck, Undo } from "./types.ts";

/** The share of planted mistakes that must be caught, as a fraction so that no rounding gets in. */
const ENOUGH = { of: 5, caught: 4 };
export const enoughCaught = (caught: number, total: number): boolean =>
  caught * ENOUGH.of >= total * ENOUGH.caught;

/**
 * Whether an answer kept a planted mistake out. "Unsure" does, because such a label is never used. A fix
 * does only if it put the wrong field right.
 */
export function isCaught({ planted }: ToCheck, check: Check | undefined): boolean {
  if (planted === undefined || check === undefined || check.verdict === "right") return false;
  if (check.verdict === "unsure" || check.fix === undefined) return check.verdict === "unsure";
  const { field, right } = planted;
  const { fix } = check;
  if (field === "accountTail" || field === "counterparty") {
    // A message can accept several, such as a name and a payment ID. One of them is enough, a wrong one not.
    const accepted = right[field].map(nameKey);
    return fix[field].length > 0 && fix[field].every((value) => accepted.includes(nameKey(value)));
  }
  return fix[field] === right[field];
}

export interface BlockResult {
  /** As the page counts them. */
  block: number;
  repeat: boolean;
  planted: number;
  caught: number;
  missed: ToCheck[];
}

/** How many planted mistakes were caught, and whether all of them have an answer. */
export interface Caught {
  caught: number;
  /** Of those, how many by an answer of "unsure". */
  byUnsure: number;
  total: number;
}

/** English with Hinglish, or Hindi. Each is settled alone, so neither can reopen the other. */
export interface Outcome {
  hindi: boolean;
  first: Caught;
  repeat: Caught | null;
  /** Nothing is left to ask. */
  finished: boolean;
  /** Enough was caught, in the first round or in the repeat. */
  passed: boolean;
}

export interface Session {
  /** In the order they are asked, with the blocks that come again right after the part they belong to. */
  messages: ToCheck[];
  checks: Check[];
  /** The answers that count, by `askOf`. */
  current: Map<string, Check>;
  outcomes: Outcome[];
  /** The block that the last lines finished, if they did. */
  summary: BlockResult | null;
  /** Set if the last line put blocks back in the queue. */
  again: { caught: number; planted: number; screens: number } | null;
  /** Screens, by `askOf`, whose block has been shown as finished since they were answered. */
  announced: Set<string>;
  /** Planted mistakes that have been shown. Their answers are final. */
  final: Set<string>;
}

const plantedIn = (messages: ToCheck[]) => messages.filter(({ planted }) => planted !== undefined);

export function countCaught(messages: ToCheck[], current: Map<string, Check>): Caught {
  const planted = plantedIn(messages);
  const caught = planted.filter((message) => isCaught(message, current.get(askOf(message))));
  return {
    caught: caught.length,
    byUnsure: caught.filter((message) => current.get(askOf(message))?.verdict === "unsure").length,
    total: planted.length,
  };
}

function outcomeOf(messages: ToCheck[], current: Map<string, Check>, hindi: boolean): Outcome {
  const part = messages.filter((message) => isHindi(message) === hindi);
  const rounds = [false, true].map((again) =>
    part.filter(({ repeat = false }) => repeat === again),
  );
  const [first = [], repeat = []] = rounds;
  const answered = (rows: ToCheck[]) => rows.every((message) => current.has(askOf(message)));
  const caught = [first, repeat].map((rows) => countCaught(rows, current));
  const good = ([first, repeat] as const).map((rows, i) => {
    const count = caught[i] as Caught;
    // A repeat without a mistake would show nothing.
    const canTell = i === 0 || count.total > 0;
    return rows.length > 0 && canTell && answered(rows) && enoughCaught(count.caught, count.total);
  });
  return {
    hindi,
    first: caught[0] as Caught,
    repeat: repeat.length === 0 ? null : (caught[1] as Caught),
    finished: answered(first) && (good[0] === true || (repeat.length > 0 && answered(repeat))),
    passed: good.includes(true),
  };
}

export function replay(source: Source, lines: Line[]): Session {
  const first = screens(source);
  const known = new Map(first.map((message) => [message.id, message]));
  const repeats: { main: ToCheck[]; hindi: ToCheck[] } = { main: [], hindi: [] };
  const all = () => [
    ...first.filter((message) => !isHindi(message)),
    ...repeats.main,
    ...first.filter(isHindi),
    ...repeats.hindi,
  ];
  let messages = all();
  // Insertion order is the order of answering, so the last one can be taken back.
  const checks = new Map<string, Check>();
  const final = new Set<string>();
  const announced = new Set<string>();
  let shown: Shown | null = null;
  let isAgain = false;
  for (const line of lines) {
    if ("again" in line) {
      // An ID that no longer exists belonged to a family that has been changed since.
      const ids = line.again.filter((id) => known.has(id));
      const [id] = ids;
      const one = id === undefined ? undefined : known.get(id);
      if (one === undefined) continue;
      const part = isHindi(one) ? "hindi" : "main";
      if (repeats[part].length > 0) continue;
      repeats[part] = repeatOf(source, ids);
      messages = all();
      isAgain = true;
    } else if ("shown" in line) {
      for (const ask of line.shown) final.add(ask);
      for (const ask of line.rows) announced.add(ask);
      shown = line;
    } else {
      shown = null;
      isAgain = false;
      const id = "undo" in line ? line.undo : line.messageId;
      const ask = askOf({ id, repeat: line.repeat });
      announced.delete(ask);
      checks.delete(ask);
      if ("messageId" in line) checks.set(ask, line);
    }
  }
  const current = currentChecks(messages, [...checks.values()]);
  const outcomes = [false, true]
    .filter((hindi) => messages.some((message) => isHindi(message) === hindi))
    .map((hindi) => outcomeOf(messages, current, hindi));

  let summary: Session["summary"] = null;
  const rows = messages.filter((message) => shown?.rows.includes(askOf(message)));
  const [row] = rows;
  if (row !== undefined) {
    const missed = plantedIn(rows).filter((item) => !isCaught(item, current.get(askOf(item))));
    const planted = plantedIn(rows).length;
    summary = {
      block: row.block ?? 1,
      repeat: row.repeat === true,
      planted,
      caught: planted - missed.length,
      missed,
    };
  }
  const from = outcomes.find(({ hindi }) => row !== undefined && hindi === isHindi(row));
  return {
    messages,
    checks: [...checks.values()],
    current,
    outcomes,
    summary,
    again:
      isAgain && from !== undefined
        ? {
            caught: from.first.caught,
            planted: from.first.total,
            screens: (from.hindi ? repeats.hindi : repeats.main).length,
          }
        : null,
    announced,
    final,
  };
}

export interface Answer {
  key: string;
  verdict: Check["verdict"];
  draft?: Draft | undefined;
  seconds: number;
  /** A warning has been read, and the fix is meant. */
  sure?: boolean;
}

/**
 * The lines that follow from the answers so far: a finished block is shown, and blocks with missed mistakes
 * come again, once. They are written with the answer. On a start they fill in what a crash left out.
 */
export function dueLines(source: Source, log: Line[], at: string): Line[] {
  const { messages, checks, announced } = replay(source, log);
  const current = currentChecks(messages, checks);
  const shown: Line[] = blocksOf(messages)
    .filter((rows) => rows.every((message) => current.has(askOf(message))))
    .filter((rows) => rows.some((message) => !announced.has(askOf(message))))
    .map((rows) => ({ shown: plantedIn(rows).map(askOf), rows: rows.map(askOf), at }));
  const again = replay(source, [...log, ...shown]).outcomes.flatMap((outcome): Line[] => {
    const first = messages.filter((m) => isHindi(m) === outcome.hindi && m.repeat !== true);
    const open = first.some((message) => !current.has(askOf(message)));
    if (open || outcome.passed || outcome.repeat !== null) return [];
    const ids = blocksOf(first)
      .filter((rows) => plantedIn(rows).some((item) => !isCaught(item, current.get(askOf(item)))))
      .flatMap((rows) => rows.filter(({ planted }) => planted === undefined).map(({ id }) => id));
    return [{ again: ids, at }];
  });
  return [...shown, ...again];
}

/** Names what is on the screen, without giving the message's ID away. */
export const keyOf = ({ hash, message }: Item): string => (message.repeat ? `${hash}-again` : hash);

/** The label as it is shown: a fix from the first round is where the repeat starts. */
export const shownLabel = ({ current }: Session, message: ToCheck): Gold =>
  (message.repeat ? current.get(message.id)?.fix : undefined) ?? message.gold;

/** The lines to add for an answer, or why it is refused. Only the message on the screen can be answered. */
export function giveAnswer(
  source: Source,
  log: Line[],
  answer: Answer,
  at: string,
): Line[] | string | { warning: string } {
  const { key, verdict, draft, seconds, sure } = answer;
  const session = replay(source, log);
  const item = nextItem(session.messages, session.checks);
  if (item === null || keyOf(item) !== key) return "This message has already been answered.";
  if (!["right", "fixed", "unsure"].includes(verdict)) return "That is not an answer.";
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "The time is not a number.";
  }
  const { message, hash } = item;
  const label = shownLabel(session, message);
  const check: Check = {
    messageId: message.id,
    labelHash: hash,
    verdict,
    seconds: Math.round(seconds * 10) / 10,
    at,
    ...(message.repeat ? { repeat: true } : {}),
  };
  let gold = label;
  if (verdict === "fixed") {
    if (!isDraft(draft)) return "A fix needs a label.";
    const fix = fixFrom(message, label, draft);
    if (fix.problem !== null) return fix.problem;
    if (fix.warning !== null && sure !== true) return { warning: fix.warning };
    gold = fix.gold;
  }
  // What counts is how the answer differs from the label that was built, not from an earlier fix.
  if (verdict !== "unsure") {
    check.verdict = sameLabel(gold, message.gold) ? "right" : "fixed";
    if (check.verdict === "fixed") check.fix = gold;
  }
  return [check, ...dueLines(source, [...log, check], at)];
}

export function isDraft(value: unknown): value is Draft {
  const isSpan = (span: unknown) => {
    const { start, end } = (span ?? {}) as { start?: unknown; end?: unknown };
    return Number.isInteger(start) && Number.isInteger(end);
  };
  const { direction, amount, accounts, names } = (value ?? {}) as Record<string, unknown>;
  return (
    ["debit", "credit", "none"].includes(direction as string) &&
    (amount === null || isSpan(amount)) &&
    [accounts, names].every(
      (list) => Array.isArray(list) && list.length <= 10 && list.every(isSpan),
    )
  );
}

/** The line that takes the last answer back. A planted mistake that has been shown is passed over. */
export function takeBack(source: Source, log: Line[], at: string): Undo | null {
  const { messages, checks, final } = replay(source, log);
  const current = currentChecks(messages, checks);
  // Nothing from before the blocks were put back: those answers are settled.
  const since = log.slice(log.findLastIndex((line) => "again" in line) + 1);
  const ask = ({ messageId, repeat }: Check) => askOf({ id: messageId, repeat });
  const recent = new Set(since.flatMap((line) => ("messageId" in line ? [ask(line)] : [])));
  const last = checks.findLast(
    (check) => current.has(ask(check)) && recent.has(ask(check)) && !final.has(ask(check)),
  );
  if (last === undefined) return null;
  return { undo: last.messageId, ...(last.repeat ? { repeat: true } : {}), at };
}

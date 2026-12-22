/** What the lines of the file add up to, and which lines an answer adds. */
import { fixFrom, sameLabel } from "./fix.ts";
import { blocksOf, currentChecks, nextItem, type Source, screens } from "./queue.ts";
import type { Check, Draft, Line, ToCheck, Undo } from "./types.ts";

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
  return sameLabel({ ...right, [field]: check.fix[field] }, right);
}

export interface BlockResult {
  block: number;
  planted: number;
  caught: number;
  missed: ToCheck[];
}

export interface Session {
  /** In the order they are asked. Blocks that are asked again hold other planted mistakes. */
  messages: ToCheck[];
  checks: Check[];
  /** The block that the last line finished, if it did. */
  summary: BlockResult | null;
  /** Set if the last line put blocks back in the queue. */
  again: { blocks: number; caught: number; planted: number } | null;
  /** How many blocks have been asked again so far. */
  repeated: number;
  /** Planted mistakes that have been shown. Their answers are final. */
  final: Set<string>;
}

const plantedIn = (messages: ToCheck[]) => messages.filter(({ planted }) => planted !== undefined);

function result(messages: ToCheck[], checks: Map<string, Check>, block: number): BlockResult {
  const planted = plantedIn(blocksOf(messages)[block - 1] ?? []);
  const missed = planted.filter((message) => !isCaught(message, checks.get(message.id)));
  return { block, planted: planted.length, caught: planted.length - missed.length, missed };
}

export function replay(source: Source, lines: Line[]): Session {
  const repeats = lines.flatMap((line) => ("again" in line ? [line.again] : []));
  let round = 0;
  let messages = screens(source);
  // Insertion order is the order of answering, so the last one can be taken back.
  let checks = new Map<string, Check>();
  const final = new Set<string>();
  let summary: Session["summary"] = null;
  let again: Session["again"] = null;
  for (const line of lines) {
    if ("again" in line) {
      const planted = plantedIn(messages);
      const answered = planted.filter(({ id }) => checks.has(id));
      again = {
        blocks: line.again.length,
        planted: answered.length,
        caught: answered.filter((message) => isCaught(message, checks.get(message.id))).length,
      };
      const blocks = blocksOf(messages);
      const asked = new Set(line.again.flatMap((n) => (blocks[n - 1] ?? []).map(({ id }) => id)));
      checks = new Map([...checks].filter(([id]) => !asked.has(id)));
      round += 1;
      messages = screens(source, { again: repeats.slice(0, round) });
    } else if ("shown" in line) {
      for (const id of line.shown) final.add(id);
      summary = result(messages, checks, line.block);
    } else {
      summary = null;
      again = null;
      if ("undo" in line) checks.delete(line.undo);
      else {
        checks.delete(line.messageId);
        checks.set(line.messageId, line);
      }
    }
  }
  return {
    messages,
    checks: [...checks.values()],
    summary,
    again,
    repeated: repeats.flat().length,
    final,
  };
}

export interface Answer {
  key: string;
  verdict: Check["verdict"];
  draft?: Draft | undefined;
  seconds: number;
}

/** The lines that a finished block adds: its planted mistakes are shown, and maybe blocks come again. */
function afterBlock(messages: ToCheck[], checks: Map<string, Check>, block: number, at: string) {
  const blocks = blocksOf(messages);
  const rows = blocks[block - 1] ?? [];
  if (!rows.every(({ id }) => checks.has(id))) return [];
  const lines: Line[] = [{ shown: plantedIn(rows).map(({ id }) => id), block, at }];
  // English and Hinglish are judged as soon as they are complete, then everything together.
  const main = messages.filter(({ lang }) => lang !== "hi");
  for (const scope of [main, messages]) {
    if (!scope.some(({ id }) => rows.some((row) => row.id === id))) continue;
    if (!scope.every(({ id }) => checks.has(id))) continue;
    const planted = plantedIn(scope);
    const missed = planted.filter((message) => !isCaught(message, checks.get(message.id)));
    if (enoughCaught(planted.length - missed.length, planted.length)) continue;
    const affected = blocks.flatMap((items, i) =>
      items.some((item) => missed.includes(item)) ? [i + 1] : [],
    );
    return [...lines, { again: affected, at }];
  }
  return lines;
}

/** The label that is on the screen, as a fix sees it. */
export const fixOf = (message: ToCheck, draft: Draft) => fixFrom(message, message.gold, draft);

/** The lines to add for an answer, or why it is refused. Only the message on the screen can be answered. */
export function giveAnswer(
  source: Source,
  log: Line[],
  answer: Answer,
  at: string,
): Line[] | string {
  const { key, verdict, draft, seconds } = answer;
  const { messages, checks } = replay(source, log);
  const item = nextItem(messages, checks);
  if (item === null || item.hash !== key) return "This message has already been answered.";
  if (!["right", "fixed", "unsure"].includes(verdict)) return "That is not an answer.";
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "The time is not a number.";
  }
  const check: Check = {
    messageId: item.message.id,
    labelHash: item.hash,
    verdict,
    seconds: Math.round(seconds * 10) / 10,
    at,
  };
  if (verdict === "fixed") {
    if (!isDraft(draft)) return "A fix needs a label.";
    const { gold, problem } = fixOf(item.message, draft);
    if (problem !== null) return problem;
    check.fix = gold;
  }
  const now = currentChecks(messages, [...checks, check]);
  return [check, ...afterBlock(messages, now, item.block, at)];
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
  const recent = new Set(since.flatMap((line) => ("messageId" in line ? [line.messageId] : [])));
  const last = checks.findLast(
    ({ messageId }) => current.has(messageId) && recent.has(messageId) && !final.has(messageId),
  );
  return last === undefined ? null : { undo: last.messageId, at };
}

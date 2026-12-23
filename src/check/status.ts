/** How far a person has checked the labels of a split, and what the answers do to them. */
import { FIELDS, type Field, type Lang, type Message } from "../core/types.ts";
import { build } from "../messages/build.ts";
import { sameLabel } from "./fix.ts";
import { readLines } from "./log.ts";
import { askOf, currentChecks, isHindi, type Source } from "./queue.ts";
import { countCaught, enoughCaught, replay, type Session } from "./session.ts";
import { loadSplit, type Places, type Split } from "./splits.ts";
import type { Check, Line, PartStatus, ToCheck } from "./types.ts";

export { enoughCaught };

/** "generated" means that nobody has looked at a label yet. */
export type LabelState = "generated" | "partly" | "checked";

/** At most one message in this many may be dropped. More means that the wording needs work. */
const ONE_IN = 20;

/** With fewer planted mistakes than this, one more or less changes the share by over a tenth. */
const FEW = 10;

export interface Status {
  state: LabelState;
  /** Nothing is left to ask. The state can still be "partly", and the parts then say why. */
  finished: boolean;
  /** Messages with an answer. */
  checked: number;
  total: number;
  corrected: number;
  /** Messages that the person was unsure about. They are left out of every score. */
  dropped: number;
  /** Planted mistakes of the first round: how many were caught, and how many there are. */
  seededCaught: number;
  seededTotal: number;
  /** The share caught in the first round, which is the one to publish. Null until all have an answer. */
  firstRoundRate: number | null;
  /** How many of the first round were caught by an answer of "unsure". */
  caughtByUnsure: number;
  /** Whether blocks were asked again because too many planted mistakes were missed. */
  repeated: boolean;
  repeatCaught: number;
  repeatTotal: number;
  parts: PartStatus[];
}

/** The answer that counts for each real message: from the repeat if there is one, else from the first round. */
function realAnswers(source: Source, session: Session): Map<string, Check> {
  const current = currentChecks(session.messages, session.checks);
  return new Map(
    build(source.families, source.seed).flatMap(({ id }) => {
      const check = current.get(askOf({ id, repeat: true })) ?? current.get(id);
      return check === undefined ? [] : [[id, check]];
    }),
  );
}

export function statusFrom(source: Source, lines: Line[], langs?: Lang[]): Status {
  const session = replay(source, lines);
  const asked = session.messages.filter(({ lang }) => langs === undefined || langs.includes(lang));
  const current = currentChecks(asked, session.checks);
  const isFirst = ({ repeat }: ToCheck) => repeat !== true;
  const total = asked.filter((message) => isFirst(message) && message.planted === undefined);
  const all = realAnswers(source, session);
  const answers = total.flatMap(({ id }) => all.get(id) ?? []);
  const count = (verdict: Check["verdict"]) =>
    answers.filter((check) => check.verdict === verdict).length;
  const first = countCaught(asked.filter(isFirst), current);
  const repeat = countCaught(
    asked.filter((message) => !isFirst(message)),
    current,
  );
  const answered = asked
    .filter(isFirst)
    .every(({ planted, id }) => planted === undefined || current.has(id));
  const parts = session.outcomes.flatMap((outcome): PartStatus[] => {
    const own = asked.filter((message) => isHindi(message) === outcome.hindi);
    if (own.length === 0) return [];
    const real = total.filter((message) => isHindi(message) === outcome.hindi);
    const dropped = real.filter(({ id }) => all.get(id)?.verdict === "unsure").length;
    const counted = countCaught(own.filter(isFirst), current);
    const short: PartStatus["short"] = [];
    if (outcome.finished && !outcome.passed) short.push("caught");
    if (outcome.finished && dropped * ONE_IN > real.length) short.push("dropped");
    return [
      {
        name: outcome.hindi ? "Hindi" : "English and Hinglish",
        finished: outcome.finished,
        total: real.length,
        dropped,
        seededCaught: counted.caught,
        seededTotal: counted.total,
        caughtByUnsure: counted.byUnsure,
        repeat: outcome.repeat && { caught: outcome.repeat.caught, total: outcome.repeat.total },
        isWeak: counted.total < FEW,
        short,
      },
    ];
  });
  const finished = parts.length > 0 && parts.every((part) => part.finished);
  const isChecked = finished && parts.every(({ short }) => short.length === 0);
  return {
    state: isChecked ? "checked" : answers.length > 0 ? "partly" : "generated",
    finished,
    checked: answers.length,
    total: total.length,
    corrected: count("fixed"),
    dropped: count("unsure"),
    seededCaught: first.caught,
    seededTotal: first.total,
    firstRoundRate: answered && first.total > 0 ? first.caught / first.total : null,
    caughtByUnsure: first.byUnsure,
    repeated: parts.some((part) => part.repeat !== null),
    repeatCaught: repeat.caught,
    repeatTotal: repeat.total,
    parts,
  };
}

/** `langs` asks about some languages alone. */
export function labelStatus(split: Split, options: Places & { langs?: Lang[] } = {}): Status {
  const { source, file } = loadSplit(split, options);
  return statusFrom(source, readLines(file), options.langs);
}

/** The real messages, with fixed labels in place and without the ones that were dropped. */
export function checkedMessages(
  source: Source,
  lines: Line[],
): { messages: Message[]; dropped: string[] } {
  const all = build(source.families, source.seed);
  const current = realAnswers(source, replay(source, lines));
  const verdictOf = ({ id }: Message) => current.get(id)?.verdict;
  return {
    messages: all
      .filter((message) => verdictOf(message) !== "unsure")
      .map((message) => {
        const fix = current.get(message.id)?.fix;
        return fix === undefined ? message : { ...message, gold: fix };
      }),
    dropped: all.filter((message) => verdictOf(message) === "unsure").map(({ id }) => id),
  };
}

/** Families where the same field was fixed in more than one message. The code that builds them is at fault. */
export function sharedFixes(
  source: Source,
  lines: Line[],
): { family: string; field: Field; rows: number }[] {
  const { families, seed } = source;
  const fixed = new Map(checkedMessages(source, lines).messages.map(({ id, gold }) => [id, gold]));
  const rows = Map.groupBy(build(families, seed), ({ family }) => family);
  return [...rows].flatMap(([family, messages]) =>
    FIELDS.flatMap((field) => {
      const changed = messages.filter(({ id, gold }) => {
        const now = fixed.get(id);
        return now !== undefined && !sameLabel(gold, { ...gold, [field]: now[field] });
      }).length;
      return changed > 1 ? [{ family, field, rows: changed }] : [];
    }),
  );
}

/**
 * Families with more than one "unsure" answer. The page refuses some fixes because of what sort of message
 * it is, so if that is wrong, this is where it shows.
 */
export function severalUnsure(source: Source, lines: Line[]): { family: string; rows: number }[] {
  const dropped = new Set(checkedMessages(source, lines).dropped);
  const rows = Map.groupBy(
    build(source.families, source.seed).filter(({ id }) => dropped.has(id)),
    ({ family }) => family,
  );
  return [...rows]
    .filter(([, messages]) => messages.length > 1)
    .map(([family, messages]) => ({ family, rows: messages.length }));
}

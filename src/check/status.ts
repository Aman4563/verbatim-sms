/** How far a person has checked the labels of a split, and what the answers do to them. */
import { FIELDS, type Field, type Lang, type Message } from "../core/types.ts";
import { build } from "../messages/build.ts";
import { sameLabel } from "./fix.ts";
import { readLines } from "./log.ts";
import { currentChecks, type Source } from "./queue.ts";
import { enoughCaught, isCaught, replay } from "./session.ts";
import { loadSplit, type Places, type Split } from "./splits.ts";
import type { Check, Line } from "./types.ts";

export { enoughCaught };

/** "generated" means that nobody has looked at a label yet. */
export type LabelState = "generated" | "partly" | "checked";

export interface Status {
  state: LabelState;
  /** Messages with an answer. */
  checked: number;
  total: number;
  corrected: number;
  /** Messages that the person was unsure about. They are left out of every score. */
  dropped: number;
  /** Planted mistakes: how many were caught, and how many there are. For a block that was asked again, the last time counts. */
  seededCaught: number;
  seededTotal: number;
  /** Blocks that were asked again because too many planted mistakes were missed. */
  blocksRepeated: number;
}

export function statusFrom(source: Source, lines: Line[], langs?: Lang[]): Status {
  const { messages, checks, repeated } = replay(source, lines);
  const asked = messages.filter(({ lang }) => langs === undefined || langs.includes(lang));
  const current = currentChecks(asked, checks);
  const real = asked.filter(({ planted }) => planted === undefined);
  const planted = asked.filter(({ planted }) => planted !== undefined);
  const answers = real.flatMap(({ id }) => current.get(id) ?? []);
  const count = (verdict: Check["verdict"]) =>
    answers.filter((check) => check.verdict === verdict).length;
  const caught = planted.filter((message) => isCaught(message, current.get(message.id))).length;
  const complete = asked.length > 0 && current.size === asked.length;
  const done = complete && enoughCaught(caught, planted.length);
  return {
    state: done ? "checked" : answers.length > 0 ? "partly" : "generated",
    checked: answers.length,
    total: real.length,
    corrected: count("fixed"),
    dropped: count("unsure"),
    seededCaught: caught,
    seededTotal: planted.length,
    blocksRepeated: repeated,
  };
}

/** `langs` asks about some languages alone. */
export function labelStatus(split: Split, options: Places & { langs?: Lang[] } = {}): Status {
  const { source, file } = loadSplit(split, options);
  return statusFrom(source, readLines(file), options.langs);
}

/** The real messages, with fixed labels in place and without the ones that were dropped. */
export function checkedMessages(
  { families, seed }: Source,
  lines: Line[],
): { messages: Message[]; dropped: string[] } {
  const all = build(families, seed);
  const { checks } = replay({ families, seed }, lines);
  const current = currentChecks(all, checks);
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
  { families, seed }: Source,
  lines: Line[],
): { family: string; field: Field; rows: number }[] {
  const fixed = new Map(
    checkedMessages({ families, seed }, lines).messages.map(({ id, gold }) => [id, gold]),
  );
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

/** What the page gets to show. It follows from the answers alone, so a reload changes nothing. */
import { relative } from "node:path";
import type { Gold } from "../core/types.ts";
import { draftOf, fixFrom } from "./fix.ts";
import { accountsIn, amountsIn, changesFrom, wordsIn } from "./places.ts";
import {
  askOf,
  blocksOf,
  currentChecks,
  type Item,
  isHindi,
  nextItem,
  type Source,
} from "./queue.ts";
import { isDraft, keyOf, replay, type Session, shownLabel, takeBack } from "./session.ts";
import { statusFrom } from "./status.ts";
import type { ItemView, Line, MissedView, Preview, ToCheck, View } from "./types.ts";
import { inWords, marksOf } from "./words.ts";

/** Blocks that are asked again count from 1 again. */
function titleOf(messages: ToCheck[], { block = 1, repeat, lang }: ToCheck): string {
  const blocks = blocksOf(messages)
    .flatMap(([first]) => first ?? [])
    .filter((first) => first.repeat === repeat)
    // Each part has a repeat of its own.
    .filter((first) => repeat !== true || isHindi(first) === isHindi({ lang }));
  return `${repeat ? "Repeat block" : "Block"} ${block} of ${blocks.length}`;
}

function itemView(session: Session, item: Item): ItemView {
  const { message, previous, place, size } = item;
  const { text, lang, sender, kind, repeat, id } = message;
  const label = shownLabel(session, message);
  const before = repeat ? session.current.get(id)?.verdict : undefined;
  return {
    key: keyOf(item),
    title: titleOf(session.messages, message),
    before: before === undefined || before === "right" ? null : before,
    place,
    size,
    lang,
    text,
    sender,
    ...inWords(label, kind),
    marks: marksOf(label),
    changed: previous === null ? null : changesFrom(previous.text, text),
    draft: draftOf(label, text),
    choices: { amount: amountsIn(text), accounts: accountsIn(text), words: wordsIn(text) },
  };
}

function missedView({ text, lang, kind, gold, planted }: ToCheck): MissedView {
  const right: Gold = planted?.right ?? gold;
  return {
    lang,
    text,
    marks: marksOf(right),
    said: inWords(gold, kind),
    right: inWords(right, kind),
    why: planted?.why ?? "",
  };
}

/** A longer time means that somebody was away from the screen. */
const LONGEST = 120;
const ENOUGH_FOR_A_PACE = 5;

export function viewOf(
  { source, file, split }: { source: Source; file: string; split: string },
  lines: Line[],
): View {
  const session = replay(source, lines);
  const { messages, checks, summary, again, outcomes } = session;
  const answers = [...currentChecks(messages, checks).values()];
  const item = nextItem(messages, checks);
  const spent = answers.reduce((sum, { seconds }) => sum + Math.min(seconds, LONGEST), 0);
  const left = messages.length - answers.length;
  const status = item === null ? statusFrom(source, lines) : null;
  const [row] = summary === null ? [] : messages.filter((m) => rowsShown(lines).includes(askOf(m)));
  const ended = row && outcomes.find(({ hindi }) => hindi === isHindi(row));
  return {
    version: lines.length,
    split,
    file: relative(process.cwd(), file),
    done: answers.length,
    total: messages.length,
    minutesLeft:
      answers.length < ENOUGH_FOR_A_PACE ? null : Math.ceil((spent / answers.length) * (left / 60)),
    item: item === null ? null : itemView(session, item),
    canUndo: takeBack(source, lines, "") !== null,
    summary:
      summary === null || row === undefined
        ? null
        : {
            title: titleOf(messages, row).replace(/ of .*/, ""),
            planted: summary.planted,
            caught: summary.caught,
            missed: summary.missed.map(missedView),
          },
    again,
    fellShort:
      ended?.finished && !ended.passed ? (ended.hindi ? "Hindi" : "English and Hinglish") : null,
    finished:
      status === null
        ? null
        : {
            isChecked: status.state === "checked",
            right: status.checked - status.corrected - status.dropped,
            corrected: status.corrected,
            dropped: status.dropped,
            caught: status.seededCaught,
            planted: status.seededTotal,
            byUnsure: status.caughtByUnsure,
            repeat: status.repeated
              ? { caught: status.repeatCaught, planted: status.repeatTotal }
              : null,
            short: status.short,
          },
  };
}

/** The screens of the block that was finished last. */
function rowsShown(lines: Line[]): string[] {
  const last = lines.findLast((line) => "shown" in line);
  return last === undefined ? [] : last.rows;
}

/** How the label on the screen would read after an edit. Null if it isn't the message on the screen. */
export function preview(
  source: Source,
  lines: Line[],
  key: string,
  draft: unknown,
): Preview | null {
  const session = replay(source, lines);
  const item = nextItem(session.messages, session.checks);
  if (item === null || keyOf(item) !== key || !isDraft(draft)) return null;
  const { gold, problem } = fixFrom(item.message, shownLabel(session, item.message), draft);
  return { ...inWords(gold, item.message.kind), marks: marksOf(gold), problem };
}

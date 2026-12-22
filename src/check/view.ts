/** What the page gets to show. It follows from the answers alone, so a reload changes nothing. */
import { relative } from "node:path";
import type { Gold } from "../core/types.ts";
import { draftOf } from "./fix.ts";
import { accountsIn, amountsIn, changesFrom, wordsIn } from "./places.ts";
import { blocksOf, currentChecks, type Item, nextItem, type Source } from "./queue.ts";
import { fixOf, isDraft, replay, takeBack } from "./session.ts";
import { statusFrom } from "./status.ts";
import type { ItemView, Line, MissedView, Preview, ToCheck, View } from "./types.ts";
import { inWords, marksOf } from "./words.ts";

function itemView({ message, hash, previous, block, place, size }: Item): ItemView {
  const { text, lang, sender, gold, kind, shownKind } = message;
  return {
    key: hash,
    block,
    place,
    size,
    lang,
    text,
    sender,
    ...inWords(gold, shownKind ?? kind),
    marks: marksOf(gold),
    changed: previous === null ? null : changesFrom(previous.text, text),
    draft: draftOf(gold),
    choices: { amount: amountsIn(text), accounts: accountsIn(text), words: wordsIn(text) },
  };
}

function missedView({ text, lang, kind, shownKind, gold, planted }: ToCheck): MissedView {
  const right: Gold = planted?.right ?? gold;
  return {
    lang,
    text,
    marks: marksOf(right),
    said: inWords(gold, shownKind ?? kind),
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
  const { messages, checks, summary, again } = replay(source, lines);
  const answers = [...currentChecks(messages, checks).values()];
  const item = nextItem(messages, checks);
  const spent = answers.reduce((sum, { seconds }) => sum + Math.min(seconds, LONGEST), 0);
  const left = messages.length - answers.length;
  const status = item === null ? statusFrom(source, lines) : null;
  return {
    split,
    file: relative(process.cwd(), file),
    done: answers.length,
    total: messages.length,
    blocks: blocksOf(messages).length,
    minutesLeft:
      answers.length < ENOUGH_FOR_A_PACE ? null : Math.ceil((spent / answers.length) * (left / 60)),
    item: item === null ? null : itemView(item),
    canUndo: takeBack(source, lines, "") !== null,
    summary: summary === null ? null : { ...summary, missed: summary.missed.map(missedView) },
    again,
    finished:
      status === null
        ? null
        : {
            right: status.checked - status.corrected - status.dropped,
            corrected: status.corrected,
            dropped: status.dropped,
            caught: status.seededCaught,
            planted: status.seededTotal,
          },
  };
}

/** How the label on the screen would read after an edit. Null if it isn't the message on the screen. */
export function preview(
  source: Source,
  lines: Line[],
  key: string,
  draft: unknown,
): Preview | null {
  const { messages, checks } = replay(source, lines);
  const item = nextItem(messages, checks);
  if (item === null || item.hash !== key || !isDraft(draft)) return null;
  const { gold, problem } = fixOf(item.message, draft);
  return { ...inWords(gold, item.message.kind), marks: marksOf(gold), problem };
}

import type { Direction, Field, Gold, Lang, Message, Span } from "../core/types.ts";

/** One answer about one label. */
export interface Check {
  messageId: string;
  /** Of the text and the label that were on the screen, so a changed label is asked again. */
  labelHash: string;
  verdict: "right" | "fixed" | "unsure";
  /** The right label, if the verdict is "fixed". */
  fix?: Gold;
  /** How long the message was on the screen. */
  seconds: number;
  /** An ISO time. */
  at: string;
}

/** The answer to this message was taken back. */
export interface Undo {
  undo: string;
  at: string;
}

/** A block was finished, and its planted mistakes were shown. Their answers are final from here on. */
export interface Shown {
  shown: string[];
  block: number;
  at: string;
}

/** Too many planted mistakes were missed, so these blocks are asked again with other mistakes. */
export interface Again {
  again: number[];
  at: string;
}

/** One line of the file with the answers. Lines are only ever added. */
export type Line = Check | Undo | Shown | Again;

/** What is wrong with a planted label. */
export interface Mistake {
  field: Field;
  /** The label that would have been right. */
  right: Gold;
  why: string;
}

/** A message to check. `planted` is set on the extra ones with a wrong label, which are never data. */
export interface ToCheck extends Message {
  planted?: Mistake;
  /** The kind whose rule is shown as the reason, if it isn't the message's own. */
  shownKind?: string;
}

/** A piece of the sentence that says what a label means. */
export interface Part {
  text: string;
  field?: Field;
}

/** A label in words. */
export interface Words {
  parts: Part[];
  /** Other answers that also count. */
  also: string[];
  /** The label guide's reason, for a message without a payment or a payment without a name. */
  note: string | null;
}

/** A label as somebody edits it: every value is a place in the text. */
export interface Draft {
  direction: Direction;
  amount: Span | null;
  accounts: Span[];
  names: Span[];
}

export interface Mark extends Span {
  field: Field;
}

/** What the page gets of a message. It never says whether the label was planted. */
export interface ItemView extends Words {
  /** Names the message and its label without giving the ID away. */
  key: string;
  block: number;
  place: number;
  size: number;
  lang: Lang;
  text: string;
  sender: string;
  marks: Mark[];
  /** What differs from the message before. Null if the wording is new. */
  changed: Span[] | null;
  draft: Draft;
  /** What each field can take when the label is edited. */
  choices: { amount: Span[]; accounts: Span[]; words: Span[] };
}

export interface MissedView {
  lang: Lang;
  text: string;
  marks: Mark[];
  said: Words;
  right: Words;
  why: string;
}

export interface View {
  split: string;
  /** Where the answers are, for the last page. */
  file: string;
  done: number;
  total: number;
  blocks: number;
  /** At this person's own pace. Null until there are some answers. */
  minutesLeft: number | null;
  /** The next message, or null if all are answered. */
  item: ItemView | null;
  /** Whether an answer can be taken back. */
  canUndo: boolean;
  /** Set right after a block is finished. */
  summary: { block: number; planted: number; caught: number; missed: MissedView[] } | null;
  /** Set if blocks have just been put back in the queue. */
  again: { blocks: number; caught: number; planted: number } | null;
  finished: {
    right: number;
    corrected: number;
    dropped: number;
    caught: number;
    planted: number;
  } | null;
}

/** What the page gets while a label is edited. */
export interface Preview extends Words {
  marks: Mark[];
  /** Why this label can't be saved, or null if it can. */
  problem: string | null;
}

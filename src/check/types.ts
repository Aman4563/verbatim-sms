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
  /** The answer was given when the message was asked again. */
  repeat?: true;
}

/** The answer to this message was taken back. */
export interface Undo {
  undo: string;
  repeat?: true;
  at: string;
}

/** A block was finished, and its planted mistakes were shown. Their answers are final from here on. */
export interface Shown {
  shown: string[];
  /** All messages of the block, by `askOf`. A number would mean another block once a family is added. */
  rows: string[];
  at: string;
}

/** Too many planted mistakes were missed, so these messages are asked again, once, with other mistakes. */
export interface Again {
  again: string[];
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
  /** Stands at the end, away from its family, because a planted message took its place. */
  alone?: true;
  /** Counts from 1, and again from 1 for the blocks that are asked again. */
  block?: number;
  /** Asked again, because too many planted mistakes were missed the first time. */
  repeat?: true;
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
  /** Such as "Block 2 of 16". */
  title: string;
  /** What the first round's answer was, if the message is asked again. A fix is what is shown now. */
  before: "fixed" | "unsure" | null;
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
  /** Changes with every saved line. The page sends it back, so an old tab can't answer. */
  version: number;
  split: string;
  /** Where the answers are, for the last page. */
  file: string;
  done: number;
  total: number;
  /** At this person's own pace. Null until there are some answers. */
  minutesLeft: number | null;
  /** The next message, or null if all are answered. */
  item: ItemView | null;
  /** Whether an answer can be taken back. */
  canUndo: boolean;
  /** Set right after a block is finished. */
  summary: { title: string; planted: number; caught: number; missed: MissedView[] } | null;
  /** Set if blocks have just been put back in the queue. */
  again: { caught: number; planted: number; screens: number; isWeak: boolean } | null;
  /** Set if the block that was just finished ended a part of the messages short of the bar. */
  fellShort: PartStatus | null;
  finished: Finished | null;
}

/** English with Hinglish, or Hindi. Each has to reach the bar alone. */
export interface PartStatus {
  name: "English and Hinglish" | "Hindi";
  finished: boolean;
  total: number;
  dropped: number;
  /** Of the first round. */
  seededCaught: number;
  seededTotal: number;
  caughtByUnsure: number;
  repeat: { caught: number; total: number } | null;
  /** So few planted mistakes that catching them shows little. */
  isWeak: boolean;
  /** What kept a finished part from the bar: too few caught, or too many dropped. */
  short: ("caught" | "dropped")[];
}

export interface Finished {
  isChecked: boolean;
  right: number;
  corrected: number;
  dropped: number;
  /** The share caught in the first round is the one that is published. */
  parts: PartStatus[];
}

/** What the page gets while a label is edited. */
export interface Preview extends Words {
  marks: Mark[];
  /** Why this label can't be saved, or null if it can. */
  problem: string | null;
}

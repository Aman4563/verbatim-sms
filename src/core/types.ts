/** Whether money left the account, arrived in it, or neither. */
export type Direction = "debit" | "credit" | "none";

/**
 * English, Hindi in Latin letters mixed with English, or Hindi in Devanagari. The others are only in
 * messages by other people: Tamil, and Tamil, Telugu, Bengali or Marathi in Latin letters mixed with English.
 */
export type Lang = "en" | "hinglish" | "hi" | "ta" | "ta-en" | "te-en" | "bn-en" | "mr-en";

/** The four fields that decide whether a message was read right. */
export const FIELDS = ["direction", "amountPaise", "accountTail", "counterparty"] as const;
export type Field = (typeof FIELDS)[number];

/** Part of a message's text: `text.slice(start, end)`. */
export interface Span {
  start: number;
  end: number;
}

/** The correct answer for a message. */
export interface Gold {
  direction: Direction;
  /** Null if the message gives no amount. */
  amountPaise: number | null;
  /**
   * Every accepted account or card, by the digits that the message shows: the last 4, or 2 or 3 if it
   * shows no more. Empty if it gives none. A card payment may name the card and its account.
   */
  accountTail: string[];
  /** Every accepted form of the name or payment ID. Empty if the message gives none. */
  counterparty: string[];
  /** Where each value stands in the text. A value may stand in more than one place. */
  spans: Partial<Record<Field, Span[]>>;
}

export interface Message {
  id: string;
  split: string;
  /** Messages of one family share their wording and field order. */
  family: string;
  /**
   * Families that say the same in nearly the same order, such as translations of each other, have one
   * root. Intervals count roots, not families. A root is never in two splits.
   */
  root: string;
  bank: string;
  /** Whether the bank appears in only one of our sets. */
  reservedBank: boolean;
  lang: Lang;
  /** What sort of message it is, such as a payment or a one-time password. */
  kind: string;
  /** Blank if the source of the message gives none. */
  sender: string;
  text: string;
  /** An ISO date, such as "2026-12-22". Blank if the source of the message gives none. */
  receivedOn: string;
  gold: Gold;
  /** Its set has too few independent payments for an interval, so payments get counts only. */
  tooFewPayments?: true;
  /** Where the message came from. */
  origin: string;
}

/**
 * What a tool made of a message. A field it doesn't offer is null and not in `offered`. Values come
 * from other people's code, so scoring checks them and never trusts these types.
 */
export interface Reading {
  direction: Direction;
  amountPaise: number | null;
  accountTail: string | null;
  counterparty: string | null;
  offered: Field[];
  /** Why there is no answer, if the tool crashed or took too long. Scoring then counts it as wrong. */
  failed?: string;
  note?: string;
}

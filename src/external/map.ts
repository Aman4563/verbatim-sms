/** Turns the rows of each outside file into our messages. Errors name a row and never quote it. */
import type { Direction, Gold, Lang, Message } from "../core/types.ts";

/** How a row differs from what its publisher wrote. `docs/outside-sets.md` gives the reason for each. */
export const CHANGES = [
  "whole-payment-id",
  "name-inside",
  "not-a-name",
  "reversal-is-credit",
  "line-breaks",
] as const;
export type Change = (typeof CHANGES)[number];

/** Why a row isn't used. */
export const REASONS = [
  "other-currency",
  "label-against-guide",
  "guide-cannot-settle",
  "copies-an-alert",
] as const;
export type Reason = (typeof REASONS)[number];

export interface OutsideMessage extends Message {
  /** The tools under test whose own examples informed this message, so they may do better on it. */
  informedBy: string[];
  changes: Change[];
}

export type Mapped =
  { message: Omit<OutsideMessage, "split" | "root" | "origin"> } | { id: string; reason: Reason };

const NOTHING: Gold = {
  direction: "none",
  amountPaise: null,
  accountTail: [],
  counterparty: [],
  spans: {},
};

function pick<T>(known: Record<string, T>, value: unknown, id: string, what: string): T {
  const found = typeof value === "string" && Object.hasOwn(known, value) ? known[value] : undefined;
  if (found === undefined) throw new Error(`${id}: unknown ${what}`);
  return found;
}

/** Fields that most outside files don't have. */
const UNKNOWN = {
  bank: "not given",
  reservedBank: false,
  sender: "",
  receivedOn: "",
  informedBy: [],
  changes: [],
};

export interface PaisaParseRow {
  id: string;
  lang: string;
  category: string;
  template_id: string | null;
  sms: string;
  label: {
    type: string;
    direction: string | null;
    amount: number | null;
    currency: string | null;
    merchant: string | null;
    account_last4: string | null;
  };
}

export function mapPaisaParse(row: PaisaParseRow): Mapped {
  const { id, label } = row;
  const languages: Record<string, Lang> = { en: "en", "hi-Latn": "hinglish", hi: "hi", ta: "ta" };
  const lang = pick(languages, row.lang, id, "language");
  const types = { transaction: true, otp: false, promotion: false, scam: false, other: false };
  const canBePayment = pick<boolean>(types, label.type, id, "type");
  // A transaction without a direction is a payment that failed.
  const directions = { debit: "debit", credit: "credit", none: "none" } as const;
  const direction = pick<Direction>(directions, label.direction ?? "none", id, "direction");
  if (direction !== "none" && !canBePayment) {
    throw new Error(`${id}: a direction on a message that is no transaction`);
  }
  if (direction !== "none" && label.currency !== null && label.currency !== "INR") {
    return { id, reason: "other-currency" };
  }
  const gold: Gold =
    direction === "none"
      ? NOTHING
      : {
          direction,
          amountPaise: label.amount === null ? null : Math.round(label.amount * 100),
          accountTail: label.account_last4 === null ? [] : [label.account_last4],
          counterparty: label.merchant === null ? [] : [label.merchant],
          spans: {},
        };
  const family = row.template_id ?? id;
  return { message: { ...UNKNOWN, id, family, lang, kind: row.category, text: row.sms, gold } };
}

export interface CorpusRow {
  id: string;
  variant_of?: string;
  source_ids: string[];
  kind: string;
  rail: string;
  bank_or_app: string;
  sender_header: string;
  raw_sms: string;
  expected: {
    direction: string;
    currency: string;
    transaction_amount_paise: number | null;
    merchant: string | null;
    account_last4: string | null;
    card_last4: string | null;
  };
}

/** The IDs of our tools, by the names that the corpus gives its sources. Its other sources aren't under test. */
const INFORMED_BY = new Map([
  ["omoi_mit", "omoi"],
  ["transaction_sms_parser_test_corpus_mit", "transaction-sms-parser"],
  ["pennywise_agpl_pattern", "pennywise"],
]);

/** Rows that are left out, by the row that they are variants of. */
const CORPUS_LEFT_OUT = new Map<string, Reason>([
  // Money that has arrived, and two payments that were made, are labelled "none".
  ["wallet-cashback-032", "label-against-guide"],
  ["no-amount-055", "label-against-guide"],
  ["amount-over-cap-057", "label-against-guide"],
  // Money between two accounts of the same customer, which is a debit for one and a credit for the other.
  ["wallet-topup-033", "guide-cannot-settle"],
  // A finished recharge that doesn't say whose money paid for it.
  ["mobile-recharge-052", "guide-cannot-settle"],
  // A private message from somebody who says that they paid.
  ["personal-contact-054", "guide-cannot-settle"],
]);

/** The name by our guide, and what was changed about the published one. */
function corpusName(row: CorpusRow, text: string): { names: string[]; change?: Change } {
  const { merchant } = row.expected;
  if (merchant === null) return { names: [] };
  const at = text.toLowerCase().indexOf(merchant.toLowerCase());
  // A place of a cash machine, a charge, or a word of the publisher's that the message doesn't have.
  if (row.rail === "atm" || at < 0 || /\b(?:fee|charges?)$/i.test(merchant)) {
    return { names: [], change: "not-a-name" };
  }
  const ending = /^@[a-z0-9-]+/i.exec(text.slice(at + merchant.length))?.[0];
  if (ending !== undefined) return { names: [merchant + ending], change: "whole-payment-id" };
  const inside = merchant.replace(/\s+salary$/i, "");
  return inside === merchant ? { names: [merchant] } : { names: [inside], change: "name-inside" };
}

export function mapCorpus(row: CorpusRow): Mapped {
  const { id, expected } = row;
  const family = row.variant_of ?? id;
  const reason = CORPUS_LEFT_OUT.get(family);
  if (reason !== undefined) return { id, reason };
  const directions = {
    debit: "debit",
    credit: "credit",
    reversal: "credit",
    future: "none",
    none: "none",
  } as const;
  const direction = pick<Direction>(directions, expected.direction, id, "direction");
  if (direction !== "none" && expected.currency !== "INR") return { id, reason: "other-currency" };

  const changes: Change[] = [];
  const text = row.raw_sms.replaceAll("\\n", "\n");
  if (text !== row.raw_sms) changes.push("line-breaks");
  if (expected.direction === "reversal") changes.push("reversal-is-credit");
  let gold = NOTHING;
  if (direction !== "none") {
    const { names, change } = corpusName(row, text);
    if (change !== undefined) changes.push(change);
    const digits = [expected.account_last4, expected.card_last4].filter((tail) => tail !== null);
    gold = {
      direction,
      amountPaise: expected.transaction_amount_paise,
      accountTail: digits,
      counterparty: names,
      spans: {},
    };
  }
  return {
    message: {
      ...UNKNOWN,
      id,
      family,
      lang: "en",
      kind: row.kind,
      bank: row.bank_or_app,
      // "UNKNOWN" and "UNKNOWN_PHONE" stand for no sender.
      sender: row.sender_header.startsWith("UNKNOWN") ? "" : row.sender_header,
      text,
      gold,
      informedBy: row.source_ids.flatMap((source) => INFORMED_BY.get(source) ?? []),
      changes,
    },
  };
}

export interface ScamRow {
  row_id: string;
  text: string;
  label: string;
  scam_type: string;
  language: string;
}

/**
 * Alerts of a debit that show nothing but a mobile number to call. A real alert may read the same. They were
 * found by searching the scam rows for words about money that moved and reading what came up. The words were
 * mostly English and Hindi, so one in another language may be missing.
 */
const COPIES_AN_ALERT = new Set([
  "e2866c10585a",
  "745c6feeb761",
  "c45b14ac1cce",
  "d59ae578a1da",
  "f6809249fd8b",
  "901a91cc1b99",
  "ad2f2007a2cc",
]);

export function mapScam(row: ScamRow): Mapped {
  const id = row.row_id;
  if (COPIES_AN_ALERT.has(id)) return { id, reason: "copies-an-alert" };
  const languages: Record<string, Lang> = {
    en: "en",
    hinglish: "hinglish",
    hi: "hi",
    ta_en: "ta-en",
    te_en: "te-en",
    bn_en: "bn-en",
    mr_en: "mr-en",
  };
  const lang = pick(languages, row.language, id, "language");
  const family = `${row.scam_type}-${lang}`;
  return {
    message: { ...UNKNOWN, id, family, lang, kind: row.scam_type, text: row.text, gold: NOTHING },
  };
}

/** The rows of a CSV file, by the names in its first line. */
export function csvRows(file: string, columns: readonly string[]): Record<string, string>[] {
  const rows: string[][] = [[]];
  // A cell in quotes, where two quotes stand for one, or a cell without. Then what ends it.
  for (const [, quoted, plain = "", end] of file.matchAll(
    /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g,
  )) {
    rows.at(-1)?.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ",") rows.push([]);
  }
  const [head = [], ...body] = rows;
  if (!columns.every((name) => head.includes(name))) throw new Error("the file has other columns");
  return body
    .filter((row) => row.length > 1)
    .map((row, i) => {
      if (row.length !== head.length) throw new Error(`row ${i + 1} has another number of cells`);
      return Object.fromEntries(head.map((name, at) => [name, row[at] ?? ""]));
    });
}

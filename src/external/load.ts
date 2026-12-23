/**
 * Messages that other people published. Their text is read from `.cache/`, where `npm run outside-sets` puts
 * it, and is never part of this repository. A file whose SHA-256 differs from `data/sources.lock.json` is refused.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import lock from "../../data/sources.lock.json" with { type: "json" };
import { FIELDS, type Field } from "../core/types.ts";
import {
  assertInText,
  type CorpusRow,
  csvRows,
  type Mapped,
  mapCorpus,
  mapPaisaParse,
  mapScam,
  type OutsideMessage,
  type Reason,
  type ScamRow,
} from "./map.ts";
import { meaningOf } from "./meaning.ts";
import { rootsOf, type ToGroup } from "./roots.ts";

export const SET_NAMES = [
  "paisaparse-test",
  "paisaparse-hard",
  "paisaparse-warning",
  "payment-corpus",
  "scam-text",
] as const;
export type SetName = (typeof SET_NAMES)[number];

interface SetInfo {
  /** Its name in the lock file. */
  source: string;
  /** The path of the file in the publisher's repository. */
  file: string;
  /** The fields that its labels allow us to score. */
  fields: readonly Field[];
  /** How its messages and labels differ from ours. `docs/outside-sets.md` says how often. */
  differences: readonly string[];
  read(file: string): Mapped[];
}

const jsonLines = (file: string): Mapped[] =>
  file
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => mapPaisaParse(JSON.parse(line)));
const NO_SENDER = "The messages come without a sender.";
const NO_BANK = "No bank is named beside a message, so there can be no interval by bank.";
const PAISAPARSE = { source: "PaisaParse SMS", read: jsonLines };
const PAISAPARSE_DIFFERENCES = [
  NO_SENDER,
  NO_BANK,
  "A shop or person in Hindi or Tamil letters counts only as written, without a brand's Latin spelling.",
  "The published amount and name of a payment that failed are dropped.",
];

export const SETS: Record<SetName, SetInfo> = {
  "paisaparse-test": {
    ...PAISAPARSE,
    file: "test.jsonl",
    fields: FIELDS,
    differences: [
      ...PAISAPARSE_DIFFERENCES,
      "Some texts start with the name of a sender. It stays in the text, and isn't given as a sender.",
    ],
  },
  "paisaparse-hard": {
    ...PAISAPARSE,
    file: "hard_test.jsonl",
    fields: FIELDS,
    differences: [
      ...PAISAPARSE_DIFFERENCES,
      "A public scheme can be the payer or payee.",
      "A payment in US dollars is left out.",
    ],
  },
  // It has no payments, so there is nothing but the direction to get right.
  "paisaparse-warning": {
    ...PAISAPARSE,
    file: "warning_test.jsonl",
    fields: ["direction"],
    differences: [NO_SENDER, NO_BANK],
  },
  "payment-corpus": {
    source: "Indian Payment SMS Corpus",
    file: "data/indian-payment-sms-dataset.json",
    fields: FIELDS,
    differences: [
      "Its name for a payment ID is the part before the @. We take the whole ID.",
      "It names somebody for cash withdrawals, card fees and card bill payments. We name nobody.",
      'It adds "salary" to the name of an employer. We take the name alone.',
      "A reversal that has reached the account is a credit.",
      "A line break written as a backslash and an n becomes a line break.",
      'A sender called "unknown" is no sender. The others have no start or ending, and some banks are invented.',
      "Rows are left out if their label says that nothing was paid and our guide says that something was, or if our guide can't settle them.",
    ],
    read: (file) => (JSON.parse(file) as { rows: CorpusRow[] }).rows.map(mapCorpus),
  },
  // Its labels say "scam" or "safe" and nothing about payments, so only the scam rows are used.
  "scam-text": {
    source: "Indian Scam SMS",
    file: "data/synthetic_audited.csv",
    fields: ["direction"],
    differences: [
      NO_SENDER,
      NO_BANK,
      "Its label says scam, not whether something was paid. We take every scam as no payment.",
      "Copies of a debit alert that show nothing but a number to call are left out, because a real alert may read the same.",
    ],
    read: (file) =>
      csvRows(file, ["row_id", "text", "label", "scam_type", "language"])
        .filter(({ label }) => label === "scam")
        .map((row) => mapScam(row as unknown as ScamRow)),
  },
};

const CACHE = join(import.meta.dirname, "..", "..", ".cache", "outside");

/** Where a file of a source is kept, where it comes from, and its pinned hash. */
export function cachedFile(
  source: string,
  file: string,
  cache = CACHE,
): { path: string; address: string; sha256: string } {
  const item = lock.sources.find(({ name }) => name === source);
  const sha256 =
    item && "files" in item ? item.files?.find(({ path }) => path === file)?.sha256 : undefined;
  if (item === undefined || sha256 === undefined) {
    throw new Error(`${file} of ${source} isn't in the lock file`);
  }
  const { hostname, pathname } = new URL(item.url);
  const address =
    hostname === "github.com"
      ? `https://raw.githubusercontent.com${pathname}/${item.revision}/${file}`
      : `${item.url}/resolve/${item.revision}/${file}`;
  // Each source has a folder of its own.
  const folder = source.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return { path: join(cache, folder, basename(file)), address, sha256 };
}

/** The text of a file, if it is the pinned one. */
export function readPinned(path: string, sha256: string): string {
  if (!existsSync(path)) throw new Error(`${path} is missing: run "npm run outside-sets"`);
  const data = readFileSync(path);
  if (createHash("sha256").update(data).digest("hex") !== sha256) {
    throw new Error(`${path} is not the pinned file`);
  }
  return data.toString("utf8");
}

export interface OutsideSet {
  name: SetName;
  /** How many rows the file has. For the scam messages, how many of them are scams. */
  rows: number;
  messages: OutsideMessage[];
  leftOut: { id: string; reason: Reason }[];
  /** Groups of like wording that held both payments and other messages, and so count as two roots. */
  crossing: number;
}

type Ungrouped = Pick<OutsideMessage, "id" | "family" | "kind" | "text" | "gold" | "published">;

/** Payments of a set with fewer roots than this get counts and no interval. */
export const FEWEST_PAYMENT_ROOTS = 10;

/** What decides the roots of a set. */
export const toGroup = (name: SetName, messages: Ungrouped[]): ToGroup[] =>
  messages.map((message) => ({
    text: message.text,
    names: message.published.counterparty,
    payment: message.gold.direction !== "none",
    sameMeaning: meaningOf(name, message),
  }));

export function readSet(name: SetName, file: string): OutsideSet {
  const { source, read } = SETS[name];
  const mapped = read(file);
  const kept = mapped.flatMap((row) => ("message" in row ? [row.message] : []));
  for (const message of kept) assertInText(message);
  const { roots, crossing } = rootsOf(name, toGroup(name, kept));
  const isPayment = (i: number) => kept[i]?.gold.direction !== "none";
  const paymentRoots = new Set(roots.filter((_, i) => isPayment(i))).size;
  const tooFew = paymentRoots < FEWEST_PAYMENT_ROOTS;
  return {
    name,
    rows: mapped.length,
    messages: kept.map((message, i) => ({
      ...message,
      split: name,
      root: roots[i] ?? "",
      origin: source,
      ...(tooFew && isPayment(i) ? { tooFewPayments: true as const } : {}),
    })),
    leftOut: mapped.flatMap((row) => ("message" in row ? [] : [row])),
    crossing,
  };
}

export function loadSet(name: SetName, cache?: string): OutsideSet {
  const { source, file } = SETS[name];
  const { path, sha256 } = cachedFile(source, file, cache);
  return readSet(name, readPinned(path, sha256));
}

/** The messages of a set that can be scored. Only the fields in `SETS[name].fields` count. */
export const loadExternal = (name: SetName, cache?: string): OutsideMessage[] =>
  loadSet(name, cache).messages;

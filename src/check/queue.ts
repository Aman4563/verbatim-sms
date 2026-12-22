/** Which message is asked next. Everything here follows from the messages and the answers so far. */
import { createHash } from "node:crypto";
import type { Lang, Message } from "../core/types.ts";
import { build, type Family } from "../messages/build.ts";
import { randomFrom } from "../messages/random.ts";
import { plantedIn } from "./plant.ts";
import type { Check, ToCheck } from "./types.ts";
import { assertReasons, NOT_A_PAYMENT } from "./words.ts";

export const BLOCK = 25;
/** Extra screens with a wrong label, for each real message. */
export const PLANTED_RATE = 0.05;

/** A set of messages, as the families that build it. */
export interface Source {
  families: Family[];
  seed: number;
}

export interface Item {
  message: ToCheck;
  hash: string;
  /** The message before it in the block, if it has the same wording. */
  previous: ToCheck | null;
  block: number;
  /** From 1. */
  place: number;
  size: number;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

const hashes = new WeakMap<Message, string>();

/** Changes if the text or any part of its label does. */
export function labelHash(message: Message): string {
  const known = hashes.get(message);
  if (known !== undefined) return known;
  const { text, gold } = message;
  const { direction, amountPaise, accountTail, counterparty, spans } = gold;
  const places = [spans.direction, spans.amountPaise, spans.accountTail, spans.counterparty].map(
    (list = []) => list.map(({ start, end }) => [start, end]),
  );
  const hash = sha256(
    JSON.stringify([text, direction, amountPaise, accountTail, counterparty, places]),
  );
  hashes.set(message, hash);
  return hash;
}

const LANGS: Lang[] = ["en", "hinglish", "hi"];
/** A fixed shuffle. A family that is added or removed doesn't move the others. */
const shuffled = <T extends { id: string }>(items: T[], key: string): T[] =>
  items
    .map((item) => ({ item, at: sha256(`${key}/${item.id}`) }))
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .map(({ item }) => item);

interface Options {
  rate?: number;
  round?: number;
  /** The blocks that were asked again, each time that happened. */
  again?: number[][];
}

const arranged = new WeakMap<Source, Map<string, ToCheck[]>>();

/**
 * All messages in the order they are asked, with the planted ones among them. They are worked out once for
 * each source, so an answer takes no time.
 */
export function screens(source: Source, options: Options = {}): ToCheck[] {
  const known = arranged.get(source) ?? new Map<string, ToCheck[]>();
  arranged.set(source, known);
  const key = JSON.stringify(options);
  const all = known.get(key) ?? arrange(source, options);
  known.set(key, all);
  return all;
}

function arrange(source: Source, options: Options): ToCheck[] {
  const { families, seed } = source;
  const { rate = PLANTED_RATE, round = 0, again = [] } = options;
  const real = Map.groupBy(build(families, seed), ({ family }) => family);
  assertReasons([...real.values()].flat());
  const rowsOf = ({ id }: Family) => real.get(id) ?? [];
  const texts = new Set([...real.values()].flat().map(({ text }) => text));
  const plant = (family: Family, turn: number): ToCheck | null => {
    const message = plantedIn(family, seed, turn, NOT_A_PAYMENT);
    return message === null || texts.has(message.text) ? null : message;
  };
  /** Up to `count` planted messages from different families, each by its family's ID. */
  const pick = (from: Family[], count: number, turn: number) => {
    const chosen = new Map<string, ToCheck>();
    for (const family of shuffled(from, `${seed}/planted/${turn}`)) {
      if (chosen.size === count) break;
      const message = plant(family, turn);
      if (message !== null) chosen.set(family.id, message);
    }
    return chosen;
  };
  const insert = (rows: ToCheck[], extra: ToCheck | undefined): ToCheck[] => {
    if (extra === undefined) return rows;
    return rows.toSpliced(randomFrom(`${seed}/place/${extra.id}`).whole(0, rows.length), 0, extra);
  };

  let all = LANGS.flatMap((lang) => {
    const own = shuffled(
      families.filter((family) => family.lang === lang),
      `${seed}/order`,
    );
    const count = Math.round(own.reduce((sum, family) => sum + rowsOf(family).length, 0) * rate);
    const chosen = pick(own, count, round);
    return own.flatMap((family) => insert(rowsOf(family), chosen.get(family.id)));
  });

  for (const [i, numbers] of again.entries()) {
    all = blocksOf(all).flatMap((block, at) => {
      if (!numbers.includes(at + 1)) return block;
      const rows = block.filter(({ planted }) => planted === undefined);
      const ids = new Set(rows.map(({ family }) => family));
      const before = new Set(block.flatMap((m) => (m.planted === undefined ? [] : [m.family])));
      const inBlock = families.filter(({ id }) => ids.has(id));
      // Other families than last time, as far as the block has any.
      const fresh = inBlock.filter(({ id }) => !before.has(id));
      const count = block.length - rows.length;
      const turn = round + i + 1;
      const chosen = pick(fresh.length >= count ? fresh : inBlock, count, turn);
      return [...Map.groupBy(rows, ({ family }) => family)].flatMap(([id, group]) =>
        insert(group, chosen.get(id)),
      );
    });
  }
  return all;
}

const isHindi = ({ lang }: Message) => lang === "hi";

/** Blocks of 25 with a natural stop after each. Hindi starts a block of its own. */
export function blocksOf(messages: ToCheck[]): ToCheck[][] {
  const parts = [messages.filter((m) => !isHindi(m)), messages.filter(isHindi)];
  return parts.flatMap((part) =>
    Array.from({ length: Math.ceil(part.length / BLOCK) }, (_, i) =>
      part.slice(i * BLOCK, (i + 1) * BLOCK),
    ),
  );
}

/** The last answer to each message, if it is about the label as it is now. */
export function currentChecks(messages: ToCheck[], checks: Check[]): Map<string, Check> {
  const last = new Map(checks.map((check) => [check.messageId, check]));
  return new Map(
    messages.flatMap((message) => {
      const check = last.get(message.id);
      return check?.labelHash === labelHash(message) ? [[message.id, check]] : [];
    }),
  );
}

/** The next message without an answer, or null. `messages` are in the order of `screens`. */
export function nextItem(messages: ToCheck[], checks: Check[]): Item | null {
  const answered = currentChecks(messages, checks);
  for (const [number, block] of blocksOf(messages).entries()) {
    const at = block.findIndex(({ id }) => !answered.has(id));
    const message = block[at];
    if (message === undefined) continue;
    const before = block[at - 1];
    return {
      message,
      hash: labelHash(message),
      previous: before?.family === message.family ? before : null,
      block: number + 1,
      place: at + 1,
      size: block.length,
    };
  }
  return null;
}

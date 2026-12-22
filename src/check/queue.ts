/** Which message is asked next. Everything here follows from the messages and the answers so far. */
import { createHash } from "node:crypto";
import type { Lang, Message } from "../core/types.ts";
import { build, type Family } from "../messages/build.ts";
import { randomFrom } from "../messages/random.ts";
import { plantedIn } from "./plant.ts";
import type { Check, ToCheck } from "./types.ts";
import { assertReasons } from "./words.ts";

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
}

const arranged = new WeakMap<Source, Map<string, ToCheck[]>>();
/** Work something out once for each source, so that an answer takes no time. */
function once(source: Source, key: string, work: () => ToCheck[]): ToCheck[] {
  const known = arranged.get(source) ?? new Map<string, ToCheck[]>();
  arranged.set(source, known);
  const all = known.get(key) ?? work();
  known.set(key, all);
  return all;
}

export const isHindi = ({ lang }: { lang: Lang }) => lang === "hi";

/** Up to `count` planted messages, each in a family of its own. Families in front come first. */
function plantIn(
  source: Source,
  order: Family[],
  count: number,
  round: number,
  taken: ReadonlySet<string>,
): Map<string, ToCheck> {
  const chosen = new Map<string, ToCheck>();
  for (const family of order) {
    if (chosen.size === count) break;
    const message = plantedIn(family, source.seed, round, taken);
    if (message !== null) chosen.set(family.id, message);
  }
  return chosen;
}

/**
 * The families one after another. One with a planted message still shows as many screens as the others: one
 * of its real rows moves to the end.
 */
function layOut(
  seed: number,
  families: { id: string; rows: ToCheck[] }[],
  planted: Map<string, ToCheck>,
  single: ToCheck[] = [],
): ToCheck[] {
  const moved: ToCheck[] = [];
  const together = families.flatMap(({ id, rows }) => {
    const extra = planted.get(id);
    if (extra === undefined) return rows;
    const random = randomFrom(`${seed}/place/${extra.id}`);
    const out = random.whole(0, rows.length - 1);
    moved.push({ ...(rows[out] as ToCheck), alone: true });
    return rows.toSpliced(out, 1).toSpliced(random.whole(0, rows.length - 1), 0, extra);
  });
  return [...together, ...shuffled([...moved, ...single], `${seed}/alone`)];
}

/** Number the blocks of 25. */
const inBlocks = (messages: ToCheck[], from: number): ToCheck[] =>
  messages.map((message, i) => ({ ...message, block: from + Math.floor(i / BLOCK) }));

/**
 * All messages in the order they are asked, with the planted ones among them. English and Hinglish come
 * first and are one part, Hindi is the other.
 */
export function screens(source: Source, options: Options = {}): ToCheck[] {
  return once(source, `first ${JSON.stringify(options)}`, () => {
    const { families, seed } = source;
    const { rate = PLANTED_RATE, round = 0 } = options;
    const real = build(families, seed);
    assertReasons(real);
    const taken = new Set(real.map(({ text }) => text));
    const rows = Map.groupBy(real, ({ family }) => family);
    const inOrder = (lang: Lang) =>
      shuffled(
        families.filter((family) => family.lang === lang),
        `${seed}/order`,
      );
    let last = 0;
    return [LANGS.filter((lang) => lang !== "hi"), LANGS.filter((lang) => lang === "hi")].flatMap(
      (langs) => {
        const planted = new Map(
          langs.flatMap((lang) => {
            const count = Math.round(real.filter((message) => message.lang === lang).length * rate);
            const order = shuffled(inOrder(lang), `${seed}/planted/${round}`);
            return [...plantIn(source, order, count, round, taken)];
          }),
        );
        const own = langs.flatMap(inOrder).map(({ id }) => ({ id, rows: rows.get(id) ?? [] }));
        const part = inBlocks(layOut(seed, own, planted), last + 1);
        last = part.at(-1)?.block ?? last;
        return part;
      },
    );
  });
}

/**
 * The messages of blocks that are asked again. `ids` are their real rows. Each family comes whole, and as
 * many new mistakes are planted as the blocks had, each in another family.
 */
export function repeatOf(source: Source, ids: string[]): ToCheck[] {
  return once(source, `again ${ids.join()}`, () => {
    const { families, seed } = source;
    const first = screens(source);
    const asked = first.filter(({ id }) => ids.includes(id));
    const whole = new Set(asked.filter(({ alone }) => !alone).map(({ family }) => family));
    const taken = new Set(first.map(({ text }) => text));
    const real = Map.groupBy(build(families, seed), ({ family }) => family);
    const own = [...whole].map((id) => ({ id, rows: real.get(id) ?? [] }));
    const single = asked.filter(({ alone, family }) => alone && !whole.has(family));
    const before = new Set(
      first.flatMap((m) => (m.planted && whole.has(m.family) ? [m.family] : [])),
    );
    // Families that had no mistake the first time come first. The others are always enough.
    const order = shuffled(
      families.filter(({ id }) => whole.has(id)),
      `${seed}/planted/again`,
    ).sort((a, b) => Number(before.has(a.id)) - Number(before.has(b.id)));
    const planted = plantIn(source, order, before.size, 1, taken);
    return inBlocks(layOut(seed, own, planted, single), 1).map((message) => ({
      ...message,
      repeat: true as const,
    }));
  });
}

/** The messages by their blocks, in order. */
export function blocksOf(messages: ToCheck[]): ToCheck[][] {
  const parts = Map.groupBy(
    messages,
    (message) => `${message.repeat ?? false} ${isHindi(message)} ${message.block}`,
  );
  return [...parts.values()];
}

/** Names a screen: the same message can be asked again. */
export const askOf = ({ id, repeat }: { id: string; repeat?: true | undefined }): string =>
  repeat ? `${id} again` : id;
const askedBy = ({ messageId, repeat }: Check) => askOf({ id: messageId, repeat });

/** The last answer to each screen, by `askOf`, if it is about the label as it is now. */
export function currentChecks(messages: ToCheck[], checks: Check[]): Map<string, Check> {
  const last = new Map(checks.map((check) => [askedBy(check), check]));
  return new Map(
    messages.flatMap((message) => {
      const check = last.get(askOf(message));
      return check?.labelHash === labelHash(message) ? [[askOf(message), check]] : [];
    }),
  );
}

/** The next message without an answer, or null. `messages` are in the order of `screens`. */
export function nextItem(messages: ToCheck[], checks: Check[]): Item | null {
  const answered = currentChecks(messages, checks);
  for (const block of blocksOf(messages)) {
    const at = block.findIndex((message) => !answered.has(askOf(message)));
    const message = block[at];
    if (message === undefined) continue;
    const before = block[at - 1];
    return {
      message,
      hash: labelHash(message),
      previous: before?.family === message.family ? before : null,
      block: message.block ?? 1,
      place: at + 1,
      size: block.length,
    };
  }
  return null;
}

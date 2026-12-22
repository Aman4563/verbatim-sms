import { assertRootName } from "../core/bootstrap.ts";
import type { Gold, Lang, Message } from "../core/types.ts";
import { randomFrom } from "./random.ts";
import { credit, type Days, fillTemplate, makeScene, type Slot } from "./slots.ts";
import {
  BANKS,
  endingsFor,
  type MoneyKind,
  NETWORKS,
  type ShopGroup,
  UNNAMED_BANK,
  UNNAMED_SENDER,
} from "./values.ts";

/** One phrasing with one order of fields. Its messages differ only in their values. */
export interface Family {
  id: string;
  /**
   * The family's own ID, or one that it shares with families in other languages that say the same in
   * nearly the same order. Set by reading, because no program can compare languages.
   */
  root: string;
  split: "dev" | "sealed";
  lang: Lang;
  kind: string;
  /** Names from `BANKS`, or only `UNNAMED_BANK`. */
  banks: string[];
  /** Which amounts fit, and which shops go with them. */
  money: ShopGroup | MoneyKind;
  days?: Days;
  /** The last letter of the sender. Without it, the kind of message decides. */
  ending?: "T" | "S" | "P";
  /** A fake comes from somebody's phone, not from a bank's sender name. */
  fromPhone?: boolean;
  template: string;
  gold: (slots: Slot[]) => Gold;
}

/** Goes up whenever the same family and seed would give another message. */
const VERSION = 3;
export const DEV_SEED = 20261223;
export const PER_FAMILY = 5;

export function fill(
  family: Family,
  seed: number,
  index: number,
): { message: Message; slots: Slot[] } {
  const random = randomFrom(`${seed}/${family.id}/${index}`);
  // The same for all messages of a family, so that each takes another bank from one shuffled list.
  const order = randomFrom(`${seed}/${family.id}`);
  const name = order.shuffle(family.banks)[index % family.banks.length];
  const bank = BANKS.find((item) => item.name === name) ?? null;
  if (bank === null && name !== UNNAMED_BANK) throw new Error(`unknown bank "${name}"`);

  const { money, days = "any" } = family;
  const scene = makeScene(random, order, index, { bank, money, days });
  const direction = family.gold === credit ? "credit" : "debit";
  const { text, slots } = fillTemplate(family.template, scene, direction);
  const phone = `+91${scene.values.phone}`;
  const network = random.pick(NETWORKS);
  const gold = family.gold(slots);
  const ending = family.ending ?? random.pick(endingsFor(family.kind, gold.direction !== "none"));
  const sender = `${network}-${bank?.sender ?? UNNAMED_SENDER}-${ending}`;
  return {
    message: {
      id: `${family.id}-${index + 1}`,
      split: family.split,
      family: family.id,
      root: family.root,
      bank: name ?? UNNAMED_BANK,
      reservedBank: bank !== null && bank.set !== "both",
      lang: family.lang,
      kind: family.kind,
      sender: family.fromPhone ? phone : sender,
      text,
      receivedOn: scene.sentOn,
      gold,
      origin: `generator ${VERSION}, seed ${seed}`,
    },
    slots,
  };
}

/** Fail for a badly named root, and if two splits share one, because then neither tests new wording. */
export function assertRootsApart(families: Family[]): void {
  const splitOf = new Map<string, string>();
  for (const { root, split } of families) {
    assertRootName(root);
    if ((splitOf.get(root) ?? split) !== split) throw new Error(`root "${root}" is in two splits`);
    splitOf.set(root, split);
  }
}

export function build(families: Family[], seed: number): Message[] {
  assertRootsApart(families);
  const messages = families.flatMap((family) =>
    Array.from({ length: PER_FAMILY }, (_, index) => fill(family, seed, index).message),
  );
  const seen = new Map<string, string>();
  for (const { id, text } of messages) {
    const twin = seen.get(text);
    if (twin !== undefined) throw new Error(`${twin} and ${id} have the same text`);
    seen.set(text, id);
  }
  return messages;
}

/** One message per line. */
export const toJsonl = (messages: Message[]): string =>
  messages.map((message) => `${JSON.stringify(message)}\n`).join("");

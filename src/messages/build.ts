import type { Gold, Lang, Message } from "../core/types.ts";
import { randomFrom } from "./random.ts";
import { credit, type Days, fillTemplate, makeScene, type Slot } from "./slots.ts";
import {
  BANKS,
  type MoneyKind,
  NETWORKS,
  type ShopGroup,
  UNNAMED_BANK,
  UNNAMED_SENDER,
} from "./values.ts";

/** One phrasing with one order of fields. Its messages differ only in their values. */
export interface Family {
  id: string;
  split: "dev" | "sealed";
  lang: Lang;
  kind: string;
  /** Names from `BANKS`, or only `UNNAMED_BANK`. */
  banks: string[];
  /** Which amounts fit, and which shops go with them. */
  money: ShopGroup | MoneyKind;
  days?: Days;
  /** A fake comes from somebody's phone, not from a bank's sender name. */
  fromPhone?: boolean;
  template: string;
  gold: (slots: Slot[]) => Gold;
}

/** Goes up whenever the same family and seed would give another message. */
const VERSION = 1;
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
  const sender = `${random.pick(NETWORKS)}-${bank?.sender ?? UNNAMED_SENDER}`;
  return {
    message: {
      id: `${family.id}-${index + 1}`,
      split: family.split,
      family: family.id,
      bank: name ?? UNNAMED_BANK,
      reservedBank: bank !== null && bank.set !== "both",
      lang: family.lang,
      kind: family.kind,
      sender: family.fromPhone ? phone : sender,
      text,
      receivedOn: scene.sentOn,
      gold: family.gold(slots),
      origin: `generator ${VERSION}, seed ${seed}`,
    },
    slots,
  };
}

export function build(families: Family[], seed: number): Message[] {
  return families.flatMap((family) =>
    Array.from({ length: PER_FAMILY }, (_, index) => fill(family, seed, index).message),
  );
}

/** One message per line. */
export const toJsonl = (messages: Message[]): string =>
  messages.map((message) => `${JSON.stringify(message)}\n`).join("");

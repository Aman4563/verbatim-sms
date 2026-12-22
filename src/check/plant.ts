/**
 * Extra messages with a wrong label. They measure how closely somebody looks, and are never data. Each is
 * a new message of a real family, and its label has the same form as the family's other labels. So only
 * reading the message shows that it is wrong.
 */
import { nameKey } from "../core/normalise.ts";
import type { Field, Gold, Span } from "../core/types.ts";
import { type Family, fill, PER_FAMILY } from "../messages/build.ts";
import { type Random, randomFrom } from "../messages/random.ts";
import type { Slot } from "../messages/slots.ts";
import type { Mistake, ToCheck } from "./types.ts";
import { rupees } from "./words.ts";

/**
 * What can be wrong. A turned direction is left out: the four labels beside it have the other one, so it
 * stands out without reading. For the same reason a message without a payment never gets a mistake.
 */
export const WRONG_FIELDS: Field[] = ["amountPaise", "accountTail", "counterparty"];
/** How many messages are tried before a family is given up. Each round has its own. */
const TRIES = 40;

interface Wrong {
  gold: Gold;
  why: string;
}
interface Made {
  gold: Gold;
  slots: Slot[];
  /** The labels of the family's real messages. */
  real: Gold[];
  /** Labels of other messages of the family, for values that look like its own. */
  donors: Gold[];
  random: Random;
}

const placeOf = ({ start, end }: Span): Span => ({ start, end });
const cents = (paise: number) => paise % 100;

/** The balance, if it could pass for a payment, or else what another message of the family says. */
function wrongAmount({ gold, slots, real, donors, random }: Made): Wrong | null {
  const { amountPaise, spans } = gold;
  if (amountPaise === null) return null;
  const right = `The amount is ${rupees(amountPaise)}`;
  const amounts = real.flatMap((label) => label.amountPaise ?? []);
  const balance = slots.find(({ name }) => name === "balance" || name === "available");
  const value = Number(balance?.value);
  // Odd paise or a far larger sum would give a balance away beside the other four.
  const passes =
    amounts.filter((amount) => cents(amount) % 50 !== 0).length > 1 &&
    value > Math.min(...amounts) &&
    value < Math.max(...amounts);
  if (balance !== undefined && passes && value !== amountPaise && random.whole(0, 1) === 0) {
    return {
      gold: { ...gold, amountPaise: value, spans: { ...spans, amountPaise: [placeOf(balance)] } },
      why: `${rupees(value)} is the balance or the limit. ${right}`,
    };
  }
  const other = donors.find((label) => label.amountPaise !== amountPaise)?.amountPaise;
  if (other === null || other === undefined) return null;
  return { gold: { ...gold, amountPaise: other }, why: right };
}

/** Two digits changed round, or the digits of another message. */
function wrongAccount({ gold, donors, random }: Made): Wrong | null {
  const [digits, ...rest] = gold.accountTail;
  if (digits === undefined) return null;
  const at = random.whole(0, digits.length - 2);
  const swapped = digits.slice(0, at) + digits[at + 1] + digits[at] + digits.slice(at + 2);
  const other = donors.map(({ accountTail }) => accountTail[0]);
  const choices = random.whole(0, 1) === 0 ? [swapped, ...other] : other;
  const wrong = choices.find((item) => item !== undefined && !gold.accountTail.includes(item));
  if (wrong === undefined) return null;
  return {
    gold: { ...gold, accountTail: [wrong, ...rest] },
    why: `The message shows ${digits}`,
  };
}

/** A name of the same sort that is nowhere in the message, with the payment ID that goes with it. */
function wrongName({ gold, real, donors }: Made): Wrong | null {
  if (gold.counterparty.length === 0) return null;
  const keys = (label: Gold) => label.counterparty.map(nameKey);
  const taken = new Set([gold, ...real].flatMap(keys));
  const other = donors.find(
    (label) =>
      label.counterparty.length === gold.counterparty.length &&
      keys(label).every((key) => !taken.has(key)),
  );
  if (other === undefined) return null;
  return {
    gold: { ...gold, counterparty: other.counterparty },
    why: `The message says ${gold.counterparty[0]}`,
  };
}

function turned({ gold }: Made): Wrong {
  const out = gold.direction === "debit";
  return {
    gold: { ...gold, direction: out ? "credit" : "debit" },
    why: `The money ${out ? "left" : "arrived"}`,
  };
}

const MAKE: Record<Field, (made: Made) => Wrong | null> = {
  direction: turned,
  amountPaise: wrongAmount,
  accountTail: wrongAccount,
  counterparty: wrongName,
};

/**
 * An extra message of a family with a wrong label, or null for a family without payments. `taken` are texts
 * that it must not repeat. Each round has messages of its own.
 */
export function plantedIn(
  family: Family,
  seed: number,
  round: number,
  taken: ReadonlySet<string>,
  fields: Field[] = WRONG_FIELDS,
): ToCheck | null {
  const real = Array.from({ length: PER_FAMILY }, (_, i) => fill(family, seed, i).message.gold);
  if (real[0]?.direction === "none") return null;
  const random = randomFrom(`${seed}/planted/${family.id}/${round}`);
  const order = random.shuffle(fields);
  const from = PER_FAMILY + round * TRIES;
  for (const field of order) {
    for (let i = from; i < from + TRIES; i += 1) {
      const { message, slots } = fill(family, seed, i);
      if (taken.has(message.text)) continue;
      const donors = Array.from(
        { length: 12 },
        (_, n) => fill(family, seed, i + n + 1).message.gold,
      );
      const { gold } = message;
      const wrong = MAKE[field]({ gold, slots, real, donors, random });
      if (wrong === null) continue;
      const planted: Mistake = { field, right: gold, why: wrong.why };
      return { ...message, id: `${family.id}-planted-${round + 1}`, gold: wrong.gold, planted };
    }
  }
  return null;
}

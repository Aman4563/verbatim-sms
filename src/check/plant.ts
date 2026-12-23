/**
 * Extra messages with a wrong label. They measure how closely somebody looks, and are never data. Each is
 * a new message of a real family. Its wrong value stands in the message, at a place that means something
 * else, and is marked there. So the sentence and the marks always agree, and only somebody who reads what
 * the marked place means can tell that it is wrong.
 */
import { accountDigits } from "../core/normalise.ts";
import type { Field, Gold, Span } from "../core/types.ts";
import { type Family, fill, PER_FAMILY } from "../messages/build.ts";
import { type Random, randomFrom } from "../messages/random.ts";
import type { Slot } from "../messages/slots.ts";
import type { Mistake, ToCheck } from "./types.ts";
import { rupees } from "./words.ts";

/**
 * How many messages are tried before a family is given up. Each round has its own. A balance in whole rupees
 * is rare, so there are many.
 */
const TRIES = { accountTail: 40, amountPaise: 1000 };

interface Wrong {
  gold: Gold;
  why: string;
}
interface Made {
  gold: Gold;
  text: string;
  slots: Slot[];
  /** Where a wrong amount has to be: in the lower or the upper half of the family's real amounts. */
  range: { from: number; to: number };
  random: Random;
}

/** Numbers in a message that are no account of its reader, and what they are. */
const OTHER_NUMBERS: Record<string, string> = {
  ref: "the reference number",
  utr: "the reference number",
  cheque: "the number of the cheque or slip",
  instruction: "the number of the instruction",
  customer: "the customer number",
  code: "the number of the mandate or receipt",
  other: "somebody else's account",
};

/** How an amount ends: whole tens of rupees, whole rupees, half rupees, or any paise. */
const endOf = (paise: number) => [1000, 100, 50, 1].findIndex((step) => paise % step === 0);

const isBalance = ({ name }: Slot) => name === "balance" || name === "available";

/** The balance or the limit, if beside the family's real amounts it could pass for one. */
function wrongAmount({ gold, slots, range }: Made): Wrong | null {
  const slot = slots.find(isBalance);
  if (slot === undefined || gold.amountPaise === null) return null;
  const value = Number(slot.value);
  // Amounts in whole tens are mostly in whole hundreds too, which a balance hardly ever is.
  const passes =
    endOf(gold.amountPaise) > 0 &&
    endOf(value) === endOf(gold.amountPaise) &&
    value > range.from &&
    value < range.to &&
    value !== gold.amountPaise;
  if (!passes) return null;
  const { start, end } = slot;
  return {
    gold: { ...gold, amountPaise: value, spans: { ...gold.spans, amountPaise: [{ start, end }] } },
    why: `${rupees(value)} is the ${slot.name === "balance" ? "balance" : "limit"}. The amount is ${rupees(gold.amountPaise)}`,
  };
}

/** The last digits of another number, as many as the account shows. */
function wrongAccount({ gold, text, slots, random }: Made): Wrong | null {
  const [digits, ...rest] = gold.accountTail;
  if (digits === undefined) return null;
  const read = ({ start, end }: Span) => accountDigits(text.slice(start, end));
  const places = gold.spans.accountTail ?? [];
  // Shown twice, the account would lose a mark, and the missing mark would give the mistake away.
  if (places.filter((place) => read(place) === digits).length !== 1) return null;
  const others = slots.flatMap(({ name, end }) => {
    const what = OTHER_NUMBERS[name];
    const place = { start: end - digits.length, end };
    const isNew = !gold.accountTail.includes(read(place));
    return what !== undefined && isNew ? [{ what, place }] : [];
  });
  if (others.length === 0) return null;
  const { what, place } = random.pick(others);
  const wrong = read(place);
  return {
    gold: {
      ...gold,
      accountTail: [wrong, ...rest],
      spans: {
        ...gold.spans,
        accountTail: places.map((old) => (read(old) === digits ? place : old)),
      },
    },
    why: `${wrong} is from ${what}. The account or card ends in ${digits}`,
  };
}

const MAKE = { amountPaise: wrongAmount, accountTail: wrongAccount };

/**
 * An extra message of a family with a wrong label, or null for a family where no wrong value would pass.
 * `taken` are texts that it must not repeat. Each round has messages of its own.
 */
export function plantedIn(
  family: Family,
  seed: number,
  round: number,
  taken: ReadonlySet<string>,
): ToCheck | null {
  const real = Array.from({ length: PER_FAMILY }, (_, i) => fill(family, seed, i).message.gold);
  if (real[0]?.direction === "none") return null;
  const amounts = real.flatMap(({ amountPaise }) => amountPaise ?? []);
  const random = randomFrom(`${seed}/planted/${family.id}/${round}`);
  const { slots } = fill(family, seed, 0);
  // Balances are often high. Without the halves, the higher amounts would be the wrong ones.
  const ordered = amounts.toSorted((a, b) => a - b);
  const [low = 0, middle = 0, high = 0] = [0, PER_FAMILY >> 1, -1].map((at) => ordered.at(at));
  const range = random.pick([
    { from: low, to: middle },
    { from: middle, to: high },
  ]);
  // The five names of a family differ if there are enough, so a sixth message must not repeat one.
  const names = real.map(({ counterparty }) => counterparty.join());
  const known = new Set(new Set(names).size === names.length ? names : []);
  const canHoldAmount = slots.some(isBalance) && amounts.some((amount) => endOf(amount) > 0);
  const order = random
    .shuffle(["amountPaise", "accountTail"] as const satisfies Field[])
    .filter((field) => field === "accountTail" || canHoldAmount);
  const from = PER_FAMILY + round * TRIES.amountPaise;
  for (const field of order) {
    for (let i = from; i < from + TRIES[field]; i += 1) {
      const { message, slots } = fill(family, seed, i);
      const { gold, text } = message;
      if (taken.has(text) || known.has(gold.counterparty.join())) continue;
      const wrong = MAKE[field]({ gold, text, slots, range, random });
      if (wrong === null) continue;
      const planted: Mistake = { field, right: gold, why: wrong.why };
      return { ...message, id: `${family.id}-planted-${round + 1}`, gold: wrong.gold, planted };
    }
  }
  return null;
}

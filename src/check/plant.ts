/**
 * Extra messages with a wrong label. They measure how closely somebody looks, and are never data. Each is
 * a new message of a real family, so nothing about it stands out.
 */
import { nameKey } from "../core/normalise.ts";
import type { Gold, Span } from "../core/types.ts";
import { type Family, fill, PER_FAMILY } from "../messages/build.ts";
import { randomFrom } from "../messages/random.ts";
import { credit, debit, type Slot } from "../messages/slots.ts";
import { EMPTY } from "./fix.ts";
import type { Mistake, ToCheck } from "./types.ts";
import { rupees } from "./words.ts";

interface Wrong extends Omit<Mistake, "right"> {
  gold: Gold;
  shownKind?: string;
}

const MONEY = ["amount", "balance", "available", "limit", "oldLimit", "minimum", "low", "charge"];
const OTHER_NAMES = ["bank", "place"];
const LONG_NUMBERS = ["ref", "utr", "cheque", "customer", "otp", "phone"];
/** Kinds where money seems to arrive. In the others that are no payment, it seems to leave. */
const SEEMS_CREDIT = [
  "reversal-pending",
  "fraud-warning",
  "fake-credit",
  "offer",
  "limit",
  "balance",
];

const placeOf = ({ start, end }: Span): Span => ({ start, end });

/** Every label that a careless reader or a slip in the code could give this payment. */
function wrongPayments({ gold, slots }: { gold: Gold; slots: Slot[] }): Wrong[] {
  const { direction, amountPaise, accountTail, counterparty, spans } = gold;
  const out = direction === "debit";
  // The reason that stands beside a name left out. It has to be one that the guide gives.
  const unnamed = out ? "charge" : "refund";
  const wrong: Wrong[] = [
    {
      field: "direction",
      gold: { ...gold, direction: out ? "credit" : "debit" },
      ...(counterparty.length === 0 ? { shownKind: unnamed } : {}),
      why: `The money ${out ? "left" : "arrived in"} the account`,
    },
    {
      field: "direction",
      gold: EMPTY,
      shownKind: out ? "upcoming" : "reversal-pending",
      why: "The message reports a payment that has happened",
    },
  ];
  for (const slot of slots) {
    const value = Number(slot.value);
    if (MONEY.includes(slot.name) && value !== amountPaise && value > 0 && amountPaise !== null) {
      wrong.push({
        field: "amountPaise",
        gold: { ...gold, amountPaise: value, spans: { ...spans, amountPaise: [placeOf(slot)] } },
        why: `${rupees(value)} is not what was paid. The amount is ${rupees(amountPaise)}`,
      });
    }
  }
  const taken = Object.values(spans).flat();
  for (const slot of slots) {
    const theirs = slot.name === "other";
    if (!theirs && !LONG_NUMBERS.includes(slot.name)) continue;
    const start = Math.max(slot.start, slot.end - 4);
    const digits = slot.value.slice(-(slot.end - start));
    if (accountTail.length === 0 || accountTail.includes(digits) || !/^\d{2,4}$/.test(digits))
      continue;
    wrong.push({
      field: "accountTail",
      gold: {
        ...gold,
        accountTail: [digits],
        spans: { ...spans, accountTail: [{ start, end: slot.end }] },
      },
      why: theirs ? "That is the other person's account" : "Those digits are not an account number",
    });
  }
  if (accountTail.length > 0) {
    wrong.push({
      field: "accountTail",
      gold: { ...gold, accountTail: [], spans: { ...spans, accountTail: [] } },
      why: "The message does show an account number",
    });
  }
  for (const slot of slots) {
    const isName = OTHER_NAMES.includes(slot.name.split(".")[0] ?? "");
    const free = taken.every(({ start, end }) => end <= slot.start || start >= slot.end);
    if (!isName || !free || counterparty.some((form) => nameKey(form) === nameKey(slot.text)))
      continue;
    wrong.push({
      field: "counterparty",
      gold: {
        ...gold,
        counterparty: [slot.text],
        spans: { ...spans, counterparty: [placeOf(slot)] },
      },
      why: slot.name.startsWith("bank")
        ? `The bank only signs the message. It did not ${out ? "get" : "send"} the money`
        : "A machine or a branch is not who was paid or who paid",
    });
  }
  if (counterparty.length > 0) {
    wrong.push({
      field: "counterparty",
      gold: { ...gold, counterparty: [], spans: { ...spans, counterparty: [] } },
      shownKind: unnamed,
      why: `The message does say who ${out ? "was paid" : "paid"}`,
    });
  }
  return wrong;
}

/** The label that a message without a payment would have if somebody took it for one. */
function wrongNonPayment(kind: string, slots: Slot[], why: string): Wrong[] {
  const isCredit = SEEMS_CREDIT.includes(kind);
  // The first sum in the message, whatever it is.
  const sum = slots.find(({ name }) => MONEY.includes(name));
  if (sum === undefined) return [];
  const read = (isCredit ? credit : debit)(
    slots.filter(({ name }) => name !== "amount").concat({ ...sum, name: "amount" }),
  );
  return [
    {
      field: "direction",
      gold: read,
      why,
      ...(read.counterparty.length === 0 ? { shownKind: isCredit ? "refund" : "charge" } : {}),
    },
  ];
}

/** An extra message of a family, with a wrong label. Null if the family offers nothing to get wrong. */
export function plantedIn(
  family: Family,
  seed: number,
  round: number,
  reasons: Record<string, string>,
): ToCheck | null {
  const { message, slots } = fill(family, seed, PER_FAMILY + round);
  const { gold } = message;
  const random = randomFrom(`${seed}/planted/${family.id}/${round}`);
  const wrong =
    gold.direction === "none"
      ? wrongNonPayment(
          family.kind,
          slots,
          `No payment: ${reasons[family.kind] ?? "none was made"}`,
        )
      : wrongPayments({ gold, slots });
  const fields = [...new Set(wrong.map(({ field }) => field))];
  if (fields.length === 0) return null;
  // The field first, so that a field with many ways to go wrong doesn't come up more often.
  const field = random.pick(fields);
  const { gold: label, why, shownKind } = random.pick(wrong.filter((item) => item.field === field));
  return {
    ...message,
    id: `${family.id}-planted-${round + 1}`,
    gold: label,
    planted: { field, right: gold, why },
    ...(shownKind === undefined ? {} : { shownKind }),
  };
}

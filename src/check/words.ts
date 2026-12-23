/** A label in plain words, and what the label guide says about it. */
import type { Gold, Message } from "../core/types.ts";
import type { Mark, Part, Words } from "./types.ts";

/** Kinds that are never a payment, each with its row in docs/LABEL_GUIDE.md. */
export const NOT_A_PAYMENT: Record<string, string> = {
  otp: "One-time password that quotes an amount",
  declined: "Declined or failed payment",
  "reversal-pending": "Failed payment that says money will come back if it was taken",
  upcoming: 'Payment that is still to come ("will be debited")',
  "collect-request": "Request to pay",
  limit: "Balance, limit, bill due or offer",
  "bill-due": "Balance, limit, bill due or offer",
  offer: "Balance, limit, bill due or offer",
  balance: "Balance, limit, bill due or offer",
  "low-balance": "Charge that the bank will take unless something is done",
  "fraud-warning": "Warning about fraud",
  "fake-credit": "Fake credit with a visible sign, such as a request to send the money back",
};

/** Payments for which the guide accepts no name. */
export const NO_NAME: Record<string, string> = {
  atm: "Cash withdrawal at an ATM: the machine or its place is not who was paid",
  interest: "Interest paid by the bank: no name counts",
  charge: "Charge taken by the bank: the bank only signs the message",
  "card-bill-payment":
    "Payment of a card bill that has reached the card: the payer is the customer",
  "cash-deposit": "Cash paid in at a branch: the branch is not who paid",
};

/** A refund usually names a shop, so this is a reason only if it doesn't. */
const NO_NAME_GIVEN: Record<string, string> = {
  ...NO_NAME,
  refund: "Failed payment put back, with no name in the message",
};

/** Kinds whose direction the guide fixes. */
export const DIRECTION_OF: Record<string, { direction: "debit" | "credit"; rule: string }> = {
  refund: {
    direction: "credit",
    rule: "A refund or reversal that has reached the account is money in",
  },
  "card-bill-payment": {
    direction: "credit",
    rule: "Payment of a card bill that has reached the card is money in",
  },
  charge: { direction: "debit", rule: "A charge that the bank has taken is money out" },
};

export const rupees = (paise: number): string =>
  `Rs ${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(paise / 100)}`;

/** `kind` decides which reason is given. */
export function inWords(gold: Gold, kind: string): Words {
  if (gold.direction === "none") {
    return {
      parts: [{ text: "Not a payment", field: "direction" }],
      also: [],
      note: NOT_A_PAYMENT[kind] ?? null,
    };
  }
  const out = gold.direction === "debit";
  const [account, ...accounts] = gold.accountTail;
  // A name says more than a payment ID, so it comes first.
  const isId = (form: string) => form.includes("@");
  const [name, ...names] = gold.counterparty.toSorted((a, b) => Number(isId(a)) - Number(isId(b)));
  const parts: Part[] = [
    gold.amountPaise === null
      ? { text: "An amount that isn't given" }
      : { text: rupees(gold.amountPaise), field: "amountPaise" },
    { text: " " },
    { text: out ? "left" : "arrived in", field: "direction" },
    ...(account === undefined
      ? [{ text: " the account or card (no number shown)" }]
      : [{ text: " account or card ending " }, { text: account, field: "accountTail" as const }]),
    ...(name === undefined
      ? [{ text: ", no name given" }]
      : [{ text: out ? ", paid to " : ", from " }, { text: name, field: "counterparty" as const }]),
  ];
  return {
    parts,
    also: [...names, ...accounts.map((digits) => `account or card ending ${digits}`)],
    note: name === undefined ? (NO_NAME_GIVEN[kind] ?? null) : null,
  };
}

/** Where a label's values stand in the text, in order and never overlapping. */
export function marksOf({ spans }: Gold): Mark[] {
  const all = Object.entries(spans).flatMap(([field, places]) =>
    places.map((place) => ({ ...place, field: field as Mark["field"] })),
  );
  let end = 0;
  return all
    .sort((a, b) => a.start - b.start)
    .filter((mark) => {
      const free = mark.start >= end && mark.end > mark.start;
      if (free) end = mark.end;
      return free;
    });
}

/** A new kind of message must get its reason before anybody checks it. */
export function assertReasons(messages: Message[]): void {
  for (const { id, kind, gold } of messages) {
    const missing =
      gold.direction === "none"
        ? NOT_A_PAYMENT[kind] === undefined
        : gold.counterparty.length === 0 && NO_NAME_GIVEN[kind] === undefined;
    if (missing) throw new Error(`${id}: the kind "${kind}" has no reason from the label guide`);
  }
}

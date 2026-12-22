import { expect, test } from "vitest";
import { FIELDS, type Message, type Reading } from "../src/core/types.ts";

test("a message and a reading share the field names that are scored", () => {
  const text = "Rs.250.00 debited from A/c XX4521 to Swiggy";
  const message: Message = {
    id: "example-1",
    split: "dev",
    family: "example",
    root: "example",
    bank: "Example Bank",
    reservedBank: false,
    lang: "en",
    kind: "payment",
    sender: "VM-EXMPLB",
    text,
    receivedOn: "2026-12-22",
    gold: {
      direction: "debit",
      amountPaise: 25000,
      accountTail: ["4521"],
      counterparty: ["Swiggy"],
      spans: { amountPaise: [{ start: 0, end: 9 }], counterparty: [{ start: 37, end: 43 }] },
    },
    origin: "invented",
  };
  const reading: Reading = {
    direction: "debit",
    amountPaise: 25000,
    accountTail: null,
    counterparty: null,
    offered: ["direction", "amountPaise"],
  };
  expect(FIELDS).toEqual(["direction", "amountPaise", "accountTail", "counterparty"]);
  for (const field of FIELDS) {
    expect(message.gold).toHaveProperty(field);
    expect(reading).toHaveProperty(field);
  }
  const marked = message.gold.spans.counterparty?.map(({ start, end }) => text.slice(start, end));
  expect(marked).toEqual(["Swiggy"]);
});

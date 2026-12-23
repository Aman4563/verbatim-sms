/** A made-up set of messages and made-up tools, for the tests of the run and of the report. */

import { senderShape } from "../../src/bench/senders.ts";
import type { BenchSet, Indexed } from "../../src/bench/sets.ts";
import type { Entry, ToolInfo } from "../../src/bench/tools.ts";
import type { ToolInput } from "../../src/core/tool.ts";
import { FIELDS, type Message, type Reading } from "../../src/core/types.ts";
import type { GuardedTool } from "../../src/tools/guard.ts";

export const NOTHING: Reading = {
  direction: "none",
  amountPaise: null,
  accountTail: null,
  counterparty: null,
  offered: [...FIELDS],
};
export const PAID: Reading = {
  direction: "debit",
  amountPaise: 1200,
  accountTail: "3456",
  counterparty: "Zebra Lanterns",
  offered: [...FIELDS],
};

export const payment = (id: string, over: Partial<Message> = {}): Message => ({
  id,
  split: "dev",
  family: `${id}-family`,
  root: `${id}-root`,
  bank: "Axis Bank",
  reservedBank: false,
  lang: "en",
  kind: "upi",
  sender: "VM-AXISBK-S",
  text: `${id}: Rs 12 debited from a/c XX3456 to Zebra Lanterns`,
  receivedOn: "",
  gold: {
    direction: "debit",
    amountPaise: 1200,
    accountTail: ["3456"],
    counterparty: ["Zebra Lanterns"],
    spans: {},
  },
  origin: "test",
  ...over,
});
export const other = (id: string, over: Partial<Message> = {}): Message =>
  payment(id, {
    kind: "otp",
    text: `${id}: the code for Rs 12 is 9`,
    gold: { direction: "none", amountPaise: null, accountTail: [], counterparty: [], spans: {} },
    ...over,
  });

export const indexed = (message: Message): Indexed => ({
  id: message.id,
  root: message.root,
  payment: message.gold.direction !== "none",
  lang: message.lang,
  sender: senderShape(message.sender),
  family: message.family,
  kind: message.kind,
  bank: message.bank,
});

export const setOf = (messages: Message[], over: Partial<BenchSet> = {}): BenchSet => ({
  name: "dev",
  mark: "m".repeat(64),
  messages,
  index: messages.map(indexed),
  leftOut: [],
  labels: ["guide"],
  ...over,
});

export const info = (id: string, over: Partial<ToolInfo> = {}): ToolInfo => ({
  id,
  label: `Tool ${id}`,
  version: "1.0",
  licence: "MIT",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  knownBanks: null,
  ...over,
});

export interface FakeEntry extends Entry {
  /** Every input that the tool got, in order. */
  seen: ToolInput[];
  /** How often it was started and closed. */
  opened: number;
  closed: number;
}

export function fakeEntry(
  id: string,
  read: (input: ToolInput, asked: number) => Reading,
  over: Partial<ToolInfo> = {},
): FakeEntry {
  const entry: FakeEntry = {
    info: info(id, over),
    files: [],
    seen: [],
    opened: 0,
    closed: 0,
    open(): GuardedTool {
      entry.opened += 1;
      return {
        ...entry.info,
        read(input) {
          entry.seen.push(input);
          return read(input, entry.seen.length);
        },
        close: async () => {
          entry.closed += 1;
        },
      };
    },
  };
  return entry;
}

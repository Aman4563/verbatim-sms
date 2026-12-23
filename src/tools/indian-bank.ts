import type { Tool } from "../core/tool.ts";
import { type Direction, FIELDS } from "../core/types.ts";
import { createParser } from "./vendor/indian-bank-sms-parser.js";

// Its readme: refuse a sender that no bank claims, unless there is no sender to look at.
const withSender = createParser({ requireKnownSender: true });
const withoutSender = createParser({ requireKnownSender: false });
/** Only the time that it reports depends on this, and we don't use that. */
const RECEIVED_AT = 0;

export const indianBank: Tool = {
  id: "indian-bank",
  label: "indian-bank-sms-parser",
  version: "0.1.0 (e5363133)",
  licence: "MIT",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  async read({ sender, text }) {
    const parser = sender === null ? withoutSender : withSender;
    const { tx } = await parser.parse(text, sender, RECEIVED_AT);
    return {
      // "Ignored" and "unparsed" come without a transaction.
      direction: (tx?.direction ?? "none") as Direction,
      amountPaise: tx?.amount_paise ?? null,
      accountTail: tx?.account_hint ?? null,
      counterparty: tx?.payee_raw ?? tx?.vpa ?? null,
      offered: this.offered,
    };
  },
};

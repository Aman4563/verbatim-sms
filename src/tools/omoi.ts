import type { Tool } from "../core/tool.ts";
import type { Reading } from "../core/types.ts";
import { canBook, classifySender, classifySms } from "./vendor/omoi-sms-parser.js";

type Values = Pick<Reading, "direction" | "amountPaise" | "counterparty">;
const NOTHING: Values = { direction: "none", amountPaise: null, counterparty: null };

function read(sender: string | null, text: string): Values {
  // Its readme: only the sender of a bank it knows may record a payment. Without a sender there is nothing
  // to check, and the text decides alone.
  if (sender !== null && !canBook(classifySender(sender))) return NOTHING;
  const result = classifySms(text);
  switch (result.kind) {
    case "debit": {
      const { amountCents, merchantRaw } = result.parsed;
      // The amount is in paise, whatever its name says.
      return { direction: "debit", amountPaise: amountCents, counterparty: merchantRaw };
    }
    // "A debit that came back."
    case "reversal":
      return { ...NOTHING, direction: "credit", amountPaise: result.amountCents };
    // It counts credits and gives no values for them.
    case "credit":
      return { ...NOTHING, direction: "credit" };
    default:
      return NOTHING;
  }
}

export const omoi: Tool = {
  id: "omoi",
  label: "omoi-sms-parser",
  version: "0.1.0 (7a865eea)",
  licence: "MIT",
  hostable: true,
  phoneSized: true,
  offered: ["direction", "amountPaise", "counterparty"],
  claimsHindi: false,
  read({ sender, text }) {
    return { ...read(sender, text), accountTail: null, offered: this.offered };
  },
};

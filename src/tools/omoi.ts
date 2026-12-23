import type { Tool } from "../core/tool.ts";
import type { Field, Reading } from "../core/types.ts";
import { canBook, classifySender, classifySms } from "./vendor/omoi-sms-parser.js";

type Values = Omit<Reading, "accountTail">;
const OFFERED: Field[] = ["direction", "amountPaise", "counterparty"];
const NOTHING: Values = {
  direction: "none",
  amountPaise: null,
  counterparty: null,
  offered: OFFERED,
};

function read(sender: string | null, text: string): Values {
  // Its readme: only the sender of a bank it knows may record a payment. Without a sender there is nothing
  // to check, and the text decides alone.
  if (sender !== null && !canBook(classifySender(sender))) return NOTHING;
  const result = classifySms(text);
  switch (result.kind) {
    case "debit": {
      const { amountCents, merchantRaw } = result.parsed;
      // The amount is in paise, whatever its name says.
      return {
        ...NOTHING,
        direction: "debit",
        amountPaise: amountCents,
        counterparty: merchantRaw,
      };
    }
    // "A debit that came back." It gives the amount and no name.
    case "reversal":
      return {
        ...NOTHING,
        direction: "credit",
        amountPaise: result.amountCents,
        offered: ["direction", "amountPaise"],
      };
    // Its readme: credits are only counted. So it offers no values for them.
    case "credit":
      return { ...NOTHING, direction: "credit", offered: ["direction"] };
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
  offered: OFFERED,
  claimsHindi: false,
  read({ sender, text }) {
    return { ...read(sender, text), accountTail: null };
  },
};

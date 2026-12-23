import { rupeesToPaise } from "../core/normalise.ts";
import type { Tool } from "../core/tool.ts";
import { FIELDS } from "../core/types.ts";
import { parser } from "./vendor/smsledger.js";

export const smsledger: Tool = {
  id: "smsledger",
  label: "smsledger",
  version: "0.1.0 (4b15e490)",
  licence: "MIT",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  read({ sender, text }) {
    // An empty sender would match no bank. Leaving it out tries them all, as documented.
    const result = parser.parse(text, sender === null ? {} : { sender });
    const found = result.ok ? result.transaction : null;
    return {
      direction: found?.type ?? "none",
      amountPaise: rupeesToPaise(found?.amount),
      accountTail: found?.accountLast4 ?? null,
      // The name as the message writes it. `merchant` is tidied up, and may be another name.
      counterparty: found?.counterparty ?? null,
      offered: this.offered,
    };
  },
};

import { rupeesToPaise } from "../core/normalise.ts";
import type { Tool } from "../core/tool.ts";
import { FIELDS } from "../core/types.ts";
import { getTransactionInfo } from "./vendor/transaction-sms-parser.js";

/** It has no options and takes no sender. */
export const transactionSmsParser: Tool = {
  id: "transaction-sms-parser",
  label: "transaction-sms-parser",
  version: "3.3.3 (9626d168)",
  licence: "MIT",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  read({ text }) {
    const { account, transaction } = getTransactionInfo(text);
    return {
      // Null means that it found no transaction in the message.
      direction: transaction.type ?? "none",
      amountPaise: rupeesToPaise(transaction.amount),
      accountTail: account.number,
      counterparty: transaction.merchant,
      offered: this.offered,
    };
  },
};

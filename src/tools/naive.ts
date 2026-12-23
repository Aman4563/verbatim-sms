import { rupeesToPaise } from "../core/normalise.ts";
import type { Tool } from "../core/tool.ts";
import { FIELDS, type Reading } from "../core/types.ts";

// The readme prints this function in full.
export function readNaively(text: string): Reading {
  const find = (pattern: RegExp) => pattern.exec(text)?.[1] ?? null;
  const out = find(/\b(debited|spent|sent|paid|withdrawn)\b/i);
  const into = find(/\b(credited|received|refunded|deposited)\b/i);
  return {
    direction: out ? "debit" : into ? "credit" : "none",
    amountPaise: rupeesToPaise(find(/(?:rs\.?|inr|₹)\s*(\d[\d,]*(?:\.\d{1,2})?)/i)),
    accountTail: find(/(?:a\/c|acct?|account|card)(?: no\.?)?[\s:]*[x*]*(\d{2,4})\b/i),
    counterparty: find(/\b(?:to|at|from)\s+(?!a\/c|your)([\w@.&' -]+?)(?=\s+on\b|[.,;(\n]|$)/i),
    offered: [...FIELDS],
  };
}

export const naive: Tool = {
  id: "naive",
  label: "A dozen lines of our own",
  version: "1",
  licence: "Apache-2.0",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  read: ({ text }) => readNaively(text),
};

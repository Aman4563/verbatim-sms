import { accountDigits, toPaise } from "../../src/core/normalise.ts";
import type { Field, Gold, Reading } from "../../src/core/types.ts";

/** Where the values that the tools gave stand in the text, for a message without a label. */
export function findPlaces(text: string, readings: Reading[]): Gold["spans"] {
  const spans: Gold["spans"] = {};
  const add = (field: Field, start: number, length: number) => {
    if (start < 0 || length === 0) return;
    spans[field] = [...(spans[field] ?? []), { start, end: start + length }];
  };
  for (const { amountPaise, accountTail, counterparty } of readings) {
    if (amountPaise !== null) {
      for (const { 0: number, index } of text.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g))
        if (toPaise(number.replace(/,+$/, "")) === amountPaise)
          add("amountPaise", index, number.replace(/,+$/, "").length);
    }
    const digits = accountDigits(accountTail ?? "");
    if (digits !== "") {
      const at = text.search(new RegExp(String.raw`(?<!\d)${digits}(?!\d)`));
      add("accountTail", at, digits.length);
    }
    const name = counterparty?.trim() ?? "";
    add("counterparty", text.toLowerCase().indexOf(name.toLowerCase()), name.length);
  }
  return spans;
}

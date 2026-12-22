/** The messages as people get them who check the labels: nothing in the sheet hints at the answer. */
import type { Message } from "../core/types.ts";
import { randomFrom } from "./random.ts";

export interface SheetRow {
  number: number;
  sender: string;
  text: string;
}

/**
 * All messages in a shuffled order, without IDs, kinds or labels. The order is the same each time, and no
 * two messages have the same text, so the answers can be matched up again.
 */
export function labelSheet(messages: Message[]): SheetRow[] {
  return randomFrom("label sheet")
    .shuffle(messages)
    .map(({ sender, text }, i) => ({ number: i + 1, sender, text }));
}

/** The last five are for the checker's answers. */
export const CHECK_COLUMNS = [
  "number",
  "sender",
  "text",
  "direction",
  "amount",
  "account",
  "counterparty",
  "remarks",
];

export function toCsv(rows: SheetRow[]): string {
  const cell = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const lines = rows.map(({ number, sender, text }) =>
    [String(number), sender, text, "", "", "", "", ""].map(cell).join(","),
  );
  return `${[CHECK_COLUMNS.join(","), ...lines].join("\r\n")}\r\n`;
}

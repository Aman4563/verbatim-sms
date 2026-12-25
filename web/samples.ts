/**
 * The six messages that the page offers. docs/demo.md has the rule in words. It looks at the labels alone, and nothing
 * here may ever look at what a tool answers.
 */
import { createHash } from "node:crypto";
import type { Direction, Lang, Message } from "../src/core/types.ts";

/** In this order on the page. The first one is there when it opens. */
export const GROUPS: { lang: Lang; direction: Direction; fraud?: true }[] = [
  { lang: "en", direction: "debit" },
  { lang: "en", direction: "none" },
  { lang: "hinglish", direction: "credit" },
  { lang: "hinglish", direction: "none" },
  { lang: "hi", direction: "debit" },
  { lang: "hi", direction: "none", fraud: true },
];
const FRAUD = "fraud-warning";

const place = ({ id }: Message) => createHash("sha256").update(id).digest("hex");
/** Something to read in every field. A message without a payment has nothing to read in any. */
const isFull = ({ gold }: Message) =>
  gold.direction === "none" ||
  (gold.amountPaise !== null && gold.accountTail.length > 0 && gold.counterparty.length > 0);

/** Of each group the message whose ID has the lowest SHA-256, and never two of the same kind. */
export function pickSamples(messages: readonly Message[]): Message[] {
  const taken = new Set<string>();
  return GROUPS.map(({ lang, direction, fraud = false }) => {
    const [first] = messages
      .filter(
        (message) =>
          message.lang === lang &&
          message.gold.direction === direction &&
          (message.kind === FRAUD) === fraud &&
          !taken.has(message.kind) &&
          isFull(message),
      )
      .sort((a, b) => (place(a) < place(b) ? -1 : 1));
    if (first === undefined) throw new Error(`no message for the group ${lang}, ${direction}`);
    taken.add(first.kind);
    return first;
  });
}

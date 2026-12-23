/**
 * Senders that are tried in a second form, for every tool alike, because the first one may be refused for a
 * reason that is ours: we haven't checked which ending a bank uses, and a real phone never shows a bare name.
 */

export const RULES = ["ending", "bank-name"] as const;
/** "ending": -S in place of -T. "bank-name": VM-NAME-S in place of NAME. */
export type SenderRule = (typeof RULES)[number];

const TRANSACTIONAL = /-t$/i;
const NAME_ALONE = /^(?=.*\p{L})[\p{L}\p{N}]+$/u;

export function otherSender(sender: string): { rule: SenderRule; sender: string } | null {
  if (TRANSACTIONAL.test(sender)) return { rule: "ending", sender: sender.replace(/t$/i, "S") };
  if (NAME_ALONE.test(sender)) return { rule: "bank-name", sender: `VM-${sender}-S` };
  return null;
}

export const SHAPES = [
  "none",
  "-T",
  "-S",
  "-P",
  "-G",
  "bank-name",
  "no-ending",
  "phone",
  "other",
] as const;
export type SenderShape = (typeof SHAPES)[number];

/** What a sender looks like, so that a report can count the forms without naming one. */
export function senderShape(sender: string): SenderShape {
  if (sender === "") return "none";
  const ending = /-([tspg])$/i.exec(sender)?.[1]?.toUpperCase();
  if (ending !== undefined) return `-${ending}` as SenderShape;
  if (/^\+?\d+$/.test(sender)) return "phone";
  if (NAME_ALONE.test(sender)) return "bank-name";
  return /^[a-z]{2}-[a-z0-9]+$/i.test(sender) ? "no-ending" : "other";
}

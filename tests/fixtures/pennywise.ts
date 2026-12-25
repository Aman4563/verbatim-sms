/**
 * The words of which PennyWise's first check wants at least one, before it reads a message at all. Its shared parser has this
 * list, and the parsers of some banks add their own. tests/docker/pennywise-ways.test.ts compares it with the source.
 */
export const FIRST_CHECK = [
  "debited",
  "credited",
  "withdrawn",
  "deposited",
  "spent",
  "received",
  "transferred",
  "paid",
] as const;

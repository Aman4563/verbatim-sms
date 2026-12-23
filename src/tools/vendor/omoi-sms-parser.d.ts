/** Written by us: the parts of the packed file that our adapter uses. */
export type SenderTrust = "BANK" | "COMMERCIAL" | "UNTRUSTED" | "ABSENT";
export function classifySender(sender?: string | null): SenderTrust;
export function canBook(trust: SenderTrust): boolean;
export function classifySms(
  body: string,
):
  | { kind: "debit"; parsed: { amountCents: number; merchantRaw: string | null } }
  | { kind: "reversal"; amountCents: number | null }
  | { kind: "credit" | "card_bill" | "upcoming" | "financial_unparsed" | "non_financial" };

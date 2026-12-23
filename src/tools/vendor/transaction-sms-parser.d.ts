/** Written by us: the parts of the packed file that our adapter uses. */
export function getTransactionInfo(message: string): {
  account: { type: "CARD" | "WALLET" | "ACCOUNT" | null; number: string | null };
  transaction: { type: "debit" | "credit" | null; amount: string | null; merchant: string | null };
};

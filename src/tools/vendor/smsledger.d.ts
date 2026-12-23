/** Written by us: the parts of the packed file that our adapter uses. */
export const parser: {
  parse(
    text: string,
    options?: { sender?: string },
  ):
    | {
        ok: true;
        transaction: {
          amount: number;
          type: "debit" | "credit";
          source: string;
          accountLast4?: string;
          counterparty?: string;
        };
      }
    | { ok: false; reason: "no_sender_match" | "no_pattern_match" };
};

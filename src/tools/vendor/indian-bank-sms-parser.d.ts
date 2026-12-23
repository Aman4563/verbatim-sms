/** Written by us: the parts of the packed file that our adapter uses. */
export function createParser(options?: { requireKnownSender?: boolean }): {
  parse(
    text: string,
    sender: string | null,
    receivedAt: number,
  ): Promise<{
    status: "parsed" | "ignored" | "unparsed";
    ignore_reason: string | null;
    profile: string | null;
    tx: {
      direction: string;
      amount_paise: number;
      account_hint: string | null;
      payee_raw: string | null;
      vpa: string | null;
    } | null;
  }>;
};

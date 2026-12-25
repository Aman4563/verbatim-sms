/** Its readme: refuse a sender that no bank claims. It looks at the sender first, so any text will do. */
import { createParser } from "../../../src/tools/vendor/indian-bank-sms-parser.js";

const parser = createParser({ requireKnownSender: true });

export async function knows(sender: string): Promise<boolean> {
  const { ignore_reason: reason } = await parser.parse("x", sender, 0);
  return reason !== "sender_not_allowed";
}

/** It has patterns for some banks and tries only those of the sender. If there are none, it says so. */
import { parser } from "../../../src/tools/vendor/smsledger.js";

export function knows(sender: string): boolean {
  const result = parser.parse("x", { sender });
  return result.ok || result.reason !== "no_sender_match";
}

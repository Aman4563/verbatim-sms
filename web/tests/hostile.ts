/**
 * A tool that attacks. A test packs it into a page as if it were a tool like the others, so it runs exactly where they
 * run, with exactly what they have. Its text says which way to try.
 */
import type { Tool } from "../../src/core/tool.ts";
import { type Target, WAYS } from "./ways.ts";

export interface Order {
  way: string;
  target: Target;
}

/** So that a test can see that the attack was tried, and not only that nothing arrived. */
async function attack({ way, target }: Order): Promise<string> {
  try {
    await WAYS.find(({ name }) => name === way)?.run(target);
    return `${way}: ran`;
  } catch (error) {
    return `${way}: ${String(error)}`;
  }
}

export const hostile: Tool = {
  id: "hostile",
  label: "A hostile tool",
  version: "1",
  licence: "Apache-2.0",
  hostable: true,
  phoneSized: true,
  offered: ["counterparty"],
  claimsHindi: false,
  read: async ({ text }) => ({
    direction: "none",
    amountPaise: null,
    accountTail: null,
    counterparty: await attack(JSON.parse(text) as Order),
    offered: ["counterparty"],
  }),
};

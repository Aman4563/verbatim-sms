/**
 * Tools that attack. A test packs one into a page as if it were a tool like the others, so it runs exactly where they
 * run, with exactly what they have.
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

/** A tool that only talks: what it has to say stands where the others give a name. */
const talking = (id: string, say: (text: string) => string | Promise<string>): Tool => ({
  id,
  label: `A hostile tool, ${id}`,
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
    counterparty: await say(text),
    offered: ["counterparty"],
  }),
});

/** The text says which way it has to try. */
export const attacker = talking("attacker", (text) => attack(JSON.parse(text) as Order));

/** What else is there than the names in the text? A plain number or text can't do anything, so it doesn't count. */
function lookAround(text: string): string {
  const known = new Set(text.split(" "));
  const found: string[] = [];
  let owner: object | null = globalThis;
  while (owner !== null && owner !== Object.prototype) {
    for (const [name, one] of Object.entries(Object.getOwnPropertyDescriptors(owner)))
      if (!known.has(name) && (one.get || one.set || Object(one.value) === one.value))
        found.push(name);
    owner = Object.getPrototypeOf(owner);
  }
  return found.length === 0 ? "nothing else" : found.join(" ");
}
export const finder = talking("finder", lookAround);

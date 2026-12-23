/** Tools that go wrong in every way we can think of. For the tests of `guarded`. */
import type { Tool } from "../../src/core/tool.ts";
import { FIELDS, type Reading } from "../../src/core/types.ts";

const answer: Reading = {
  direction: "debit",
  amountPaise: 100,
  accountTail: null,
  counterparty: null,
  offered: [...FIELDS],
};
const tool = (id: string, read: Tool["read"]): Tool => ({
  id,
  label: id,
  version: "1",
  licence: "none",
  hostable: false,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
  read,
});

export const tools: Tool[] = [
  tool("throws", ({ text }) => {
    throw new TypeError(`cannot read ${text}`);
  }),
  tool("rejects", async () => Promise.reject(new RangeError("no"))),
  tool("never-ends", ({ text }) => {
    while (text !== "stop") {}
    return answer;
  }),
  tool("never-answers", ({ text }) => (text === "stop" ? answer : new Promise(() => {}))),
  tool("exits", () => process.exit(0)),
  tool("fails-later", ({ text }) => {
    if (text === "stop") return answer;
    setTimeout(() => {
      throw new Error("too late");
    });
    return new Promise(() => {});
  }),
  tool("gives-a-function", () => ({ ...answer, note: (() => {}) as unknown as string })),
];

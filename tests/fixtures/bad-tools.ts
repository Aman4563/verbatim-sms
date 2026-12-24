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
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let busy = false;
let answered = 0;
let loaded = 0;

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
  tool("throws-after-its-answer", async ({ text }) => {
    if (text === "first") {
      setTimeout(() => {
        throw new Error("too late");
      }, 5);
      return answer;
    }
    await wait(60);
    return answer;
  }),
  tool("hates-company", async () => {
    if (busy) throw new Error("two at a time");
    busy = true;
    await wait(20);
    busy = false;
    return answer;
  }),
  tool("counts", ({ text }) => {
    if (text === "throw") throw new TypeError("no");
    if (text === "hang") while (true) {}
    answered += 1;
    return { ...answer, amountPaise: answered };
  }),
  {
    ...tool("slow-to-load", () => ({ ...answer, amountPaise: loaded })),
    async load() {
      await wait(600);
      loaded += 1;
    },
  },
  {
    ...tool("does-not-load", () => answer),
    load: async () => Promise.reject(new Error("a file is missing")),
  },
  tool("gives-nothing", () => undefined as unknown as Reading),
  tool("gives-null", async () => null as unknown as Reading),
  tool("gives-a-function", () => ({ ...answer, note: (() => {}) as unknown as string })),
];

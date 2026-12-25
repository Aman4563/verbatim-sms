/** Tools that go wrong, each in its own way. */
import type { Tool } from "../../src/core/tool.ts";
import { FIELDS } from "../../src/core/types.ts";

const about: Omit<Tool, "id" | "label" | "read"> = {
  version: "1",
  licence: "Apache-2.0",
  hostable: true,
  phoneSized: true,
  offered: [...FIELDS],
  claimsHindi: false,
};

/** Never answers a message that says so, and reads all others. */
export const stuck: Tool = {
  ...about,
  id: "stuck",
  label: "A tool that gets stuck",
  read: ({ text }) => {
    while (text.includes("STUCK")) {
      // For ever.
    }
    return Promise.resolve({
      direction: "debit",
      amountPaise: 9000,
      accountTail: "4521",
      counterparty: "ASHA STORES",
      offered: [...FIELDS],
    });
  },
};

export const crashing: Tool = {
  ...about,
  id: "crashing",
  label: "A tool that crashes",
  read: () => {
    throw new Error("a text that must not reach the console");
  },
};

/** Tells what it got. */
export const echo: Tool = {
  ...about,
  id: "echo",
  label: "A tool that repeats",
  read: ({ text, sender }) =>
    Promise.resolve({
      direction: "none",
      amountPaise: null,
      accountTail: sender,
      counterparty: text,
      offered: [...FIELDS],
    }),
};

/** Answers with things that nobody asked for. */
export const rude: Tool = {
  ...about,
  id: "rude",
  label: "A tool with odd answers",
  read: () =>
    Promise.resolve({
      direction: "sideways" as "debit",
      amountPaise: Number.NaN,
      accountTail: "<img src=x onerror=alert(1)>",
      counterparty: `<b>bold</b> ${"long".repeat(500)}`,
      offered: [...FIELDS],
    }),
};

/** Why some tools read so few payments right: figures from made-up results, and no word that these don't bear out. */
import { describe, expect, test } from "vitest";
import { summarise } from "../src/bench/report.ts";
import type { ToolInfo } from "../src/bench/tools.ts";
import { otherWay, whyLow } from "../src/bench/why.ts";
import { FIELDS, type Message, type Reading } from "../src/core/types.ts";
import { info, NOTHING, other, PAID, payment } from "./fixtures/bench.ts";
import { type Answer, resultsOf } from "./fixtures/results.ts";

const many = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));
/** 9 payments from Axis Bank, 5 from Yes Bank and 4 other messages, 3 and 1. One more payment is in Hindi, and never counts. */
const messages: Message[] = [
  ...many(9, (i) => payment(`a${i}`)),
  ...many(5, (i) => payment(`y${i}`, { bank: "Yes Bank" })),
  ...many(4, (i) => other(`o${i}`, i === 3 ? { bank: "Yes Bank" } : {})),
  payment("h0", { lang: "hi" }),
];
const nameless: Reading = { ...PAID, counterparty: null };
const wrongAmount: Reading = { ...PAID, amountPaise: 9900 };
const answers =
  (given: Record<string, Reading>): Answer =>
  ({ id }) =>
    given[id] ?? NOTHING;
/** Nothing was paid in these two, one from each bank. They aren't payments that a tool reads, whatever it makes of them. */
const misread = { o0: PAID, o3: PAID };
const AXIS = { knownBanks: ["Axis Bank"] };
const noAccount = { offered: FIELDS.filter((field) => field !== "accountTail") };
const withoutAccount = (reading: Reading): Reading => ({
  ...reading,
  ...noAccount,
  accountTail: null,
});

const why = (...tools: [ToolInfo, Answer][]) => {
  const results = resultsOf({ dev: messages }, tools);
  const own = summarise(results).sets.dev?.groups.all?.tools ?? {};
  return whyLow(
    tools.map(([tool]) => tool),
    own,
  ).join("\n");
};
const line = (start: string, text: string) =>
  text.split("\n").find((one) => one.startsWith(`- **${start}**`));

describe("each reason gives the figures of the results", () => {
  test("smsledger", () => {
    const tool = info("smsledger", { label: "Ledger (repository version)", ...AXIS });
    expect(line("Ledger", why([tool, answers(misread)]))).toBe(
      "- **Ledger** answers only if a message follows one of its 50 patterns for one bank. None of these 14 payments does: 5 come from other banks, and 9 from its own banks with other wordings.",
    );
    // It is wrong as soon as one payment is read.
    expect(why([tool, answers({ a0: nameless })])).toBe("");
  });
  test("indian-bank-sms-parser", () => {
    const tool = info("indian-bank", { label: "Indian", ...AXIS });
    const some = { a0: PAID, a1: nameless, a2: PAID, ...misread };
    expect(line("Indian", why([tool, answers(some)]))).toBe(
      "- **Indian** has rules for one bank and refuses the other 5 payments by their sender. The remaining 9 have no wording that it knows. It reads 3 of them with its general rules, 2 right.",
    );
    expect(why([tool, answers({ ...some, y0: nameless })])).toBe("");
    expect(why([tool, answers(misread)])).toBe("");
  });
  test("omoi-sms-parser", () => {
    const tool = info("omoi", { label: "Omoi", ...AXIS, ...noAccount });
    const some = {
      a0: withoutAccount(PAID),
      a1: withoutAccount(PAID),
      a2: withoutAccount(nameless),
      a3: withoutAccount(PAID),
      o0: withoutAccount(PAID),
      o3: withoutAccount(PAID),
    };
    expect(line("Omoi", why([tool, answers(some)]))).toBe(
      "- **Omoi** never gives an account, so no payment can be right in all four fields. It refuses 5 by their sender. On what it offers, 3 of the 14 are right.",
    );
    expect(why([tool, answers({ ...some, y0: withoutAccount(PAID) })])).toBe("");
    expect(why([{ ...tool, offered: [...FIELDS] }, answers(some)])).toBe("");
  });
  test("PennyWise", () => {
    const tool = info("pennywise", { label: "Penny", ...AXIS });
    const some = {
      a0: PAID,
      a1: PAID,
      a2: nameless,
      a3: nameless,
      a4: nameless,
      a5: PAID,
      a6: PAID,
      ...misread,
    };
    const rest =
      'It takes none of the other 7 for a payment: 5 are from banks that it doesn\'t know, and most of the rest have none of the words that its first check looks for, such as "debited" or "spent".';
    expect(line("Penny", why([tool, answers(some)]))).toBe(
      `- **Penny** reads 7 of the 14, and the amount is right in all 7. In 3 of them the name is missing, wrong or made up. ${rest}`,
    );
    expect(line("Penny", why([tool, answers({ ...some, a0: wrongAmount })]))).toContain(
      "reads 7 of the 14, and the amount is right in 6 of these. In 3 of them",
    );
    expect(why([tool, answers({ ...some, y0: PAID })])).toBe("");
    expect(why([tool, answers(misread)])).toBe("");
  });
  test("transaction-sms-parser", () => {
    const tool = info("transaction-sms-parser", { label: "Parser" });
    const some = {
      a0: PAID,
      a1: { ...nameless, direction: "credit" as const },
      a2: nameless,
      // It gives values, but takes the message for none.
      a3: { ...nameless, direction: "none" as const },
      y0: { ...nameless, accountTail: null },
      ...misread,
    };
    expect(line("Parser", why([tool, answers(some)]))).toBe(
      "- **Parser** has the amount right in 5 of the 14, the account in 4, the direction in 3 and the name in 1. It also reads 2 of the 4 other messages as payments.",
    );
  });
});

describe("the part as a whole", () => {
  const parser: [ToolInfo, Answer] = [info("transaction-sms-parser"), () => NOTHING];
  test("says how our messages favour one kind of tool, and names the model only if it is there", () => {
    const text = why(parser);
    expect(text).toContain(
      "Our messages never share 8 words in a row with their files, [on purpose]",
    );
    expect(text).toContain("](../docs/method.md#which-banks-they-know)");
    expect(text).not.toContain("altslate");
    expect(why(parser, [info("altslate"), () => PAID])).toContain(
      "An AI wrote ours too, which may favour it.",
    );
  });
  test("is empty for tools without a reason, and for one with outcomes missing", () => {
    expect(why([info("a"), () => NOTHING])).toBe("");
    const results = resultsOf({ dev: messages }, [parser]);
    const own = results.sets.dev?.outcomes;
    if (own === undefined) throw new Error("no outcomes");
    own["transaction-sms-parser"] = own["transaction-sms-parser"]?.slice(3) ?? [];
    expect(whyLow([parser[0]], summarise(results).sets.dev?.groups.all?.tools ?? {})).toEqual([]);
  });
});

test("the other way to read without a sender is given only beside the figures that it was counted with", () => {
  const wayOf = (total: number, right: number) => {
    const list = many(total, (i) => payment(`p${i}`));
    const known = new Set(list.slice(0, right).map(({ id }) => id));
    const results = resultsOf({ dev: list }, [
      [info("pennywise"), ({ id }, sender) => (sender === null && known.has(id) ? PAID : NOTHING)],
    ]);
    return otherWay(summarise(results).sets.dev?.groups.all?.tools.pennywise);
  };
  expect(wayOf(315, 99)).toEqual([
    "Without a sender, PennyWise's Android app reads another way. That way it would get 115 of 315 right and not 99. The 115 was counted by a test, not in the run. [Why we don't take it](../docs/method.md#pennywise-without-a-sender).",
  ]);
  expect(wayOf(315, 98)).toEqual([]);
  expect(wayOf(314, 99)).toEqual([]);
  expect(otherWay(undefined)).toEqual([]);
});

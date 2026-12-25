/** What the page does to a message before a tool reads it, and what it says about the readings. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Message, Reading } from "../src/core/types.ts";
import { agreementOn } from "../web/frame/agree.ts";
import {
  cut,
  forTools,
  HIDDEN,
  hideCode,
  LONGEST,
  showsTwoPayments,
} from "../web/frame/message.ts";

const messages = readFileSync("data/dev.jsonl", "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);

describe("a one-time password", () => {
  it.each([
    ["482913 is the OTP for Rs 500.00 at a shop, card xx1353.", "482913"],
    ["OTP: 4829. Do not share it.", "4829"],
    ["Your one-time password is 48291375 for a/c XX1353", "48291375"],
    ["OTP482913 for INR 1,200", "482913"],
    ["Use 482-913 as your verification code. Valid till 12:30 on 03/10/2026.", "482-913"],
    ["Rs.1200 bhejne ka OTP 482 913 hai", "482 913"],
    ["आपका ओटीपी ४८२९१३ है, राशि ₹5000", "४८२९१३"],
    ["482913 आपका ओटीपी है", "482913"],
  ])("is hidden: %s", (text, code) => {
    const hidden = hideCode(text);
    expect(hidden).toBe(text.replace(code, code.replace(/[\d०-९]/g, HIDDEN)));
    expect(hidden).toHaveLength(text.length);
  });

  it("is hidden in every message of ours that has one, and nothing else is ever hidden", () => {
    for (const { kind, text } of messages) {
      const hidden = [...hideCode(text)].filter((sign) => sign === HIDDEN).length;
      expect([text, hidden]).toEqual([text, kind === "otp" ? 6 : 0]);
    }
  });

  it("stays hidden if the text is looked at again, as at every key", () => {
    const once = hideCode("482913 is the OTP for Rs 500.00");
    expect(hideCode(once)).toBe(once);
    expect(hideCode(`${once} at a shop`)).toBe(`${once} at a shop`);
  });

  it("is hidden as a whole if it is typed key by key", () => {
    const typed = (text: string) => [...text].reduce((shown, key) => hideCode(shown + key), "");
    expect(typed("OTP is 739164 for Rs.500.00")).toBe("OTP is ●●●●●● for Rs.500.00");
    expect(typed("OTP is 739 164.")).toBe("OTP is ●●● ●●●.");
    expect(typed("73916402 is your OTP for Rs 5000 on card 4521")).toBe(
      "●●●●●●●● is your OTP for Rs 5000 on card 4521",
    );
  });

  it("never reaches a tool: it gets zeros, and all other text as it is", () => {
    const text = "482913 is the OTP for Rs 500.00";
    expect(forTools(hideCode(text))).toBe("000000 is the OTP for Rs 500.00");
    for (const message of messages.filter(({ kind }) => kind !== "otp"))
      expect(forTools(hideCode(message.text))).toBe(message.text);
  });
});

describe("a long text", () => {
  it("is cut at the limit, and never through a sign", () => {
    expect(cut("a".repeat(LONGEST))).toHaveLength(LONGEST);
    expect(cut("a".repeat(LONGEST + 1))).toHaveLength(LONGEST);
    expect(cut(`${"a".repeat(LONGEST - 1)}😀b`)).toBe("a".repeat(LONGEST - 1));
  });
});

describe("two payments in one text", () => {
  it.each([
    "Rs.90.00 debited from A/c XX4521 on 05-01-26. Rs.700.00 credited to A/c XX4521 on 05-01-26.",
    "Sent Rs.250.00 to ASHA STORES\nSent Rs.90.00 to RAVI MEDICALS",
    "Rs 500 withdrawn at ATM. Avl Bal Rs 900. Rs 20 debited as a charge.",
    "आपके खाते से ₹500 काटे गए। आपके खाते में ₹900 जमा हुए।",
  ])("are noticed: %s", (text) => {
    expect(showsTwoPayments(text)).toBe(true);
  });

  it.each([
    "Rs.90.00 debited from A/c XX4521. Avl Bal Rs.700.00",
    "Rs.90.00 debited from A/c XX4521 and sent to ASHA STORES. Total due Rs 700",
    "Rs.90.00 debited. If you did not send Rs.90.00, call the bank.",
  ])("are not seen where there is one: %s", (text) => {
    expect(showsTwoPayments(text)).toBe(false);
  });

  it("are not seen in any message of ours", () => {
    expect(messages.filter(({ text }) => showsTwoPayments(text)).map(({ id }) => id)).toEqual([]);
  });
});

describe("where the tools agree", () => {
  const reading = (values: Partial<Reading>): Reading => ({
    direction: "none",
    amountPaise: null,
    accountTail: null,
    counterparty: null,
    offered: ["direction", "amountPaise", "accountTail", "counterparty"],
    ...values,
  });
  const say = (
    field: "direction" | "amountPaise" | "accountTail" | "counterparty",
    values: Partial<Reading>[],
  ) => agreementOn(field, values.map(reading));

  it("counts the tools that say the same, however they write it", () => {
    expect(
      say("counterparty", [
        { counterparty: "ASHA STORES" },
        { counterparty: "Asha  Stores." },
        { counterparty: "ASHA" },
        {},
      ]),
    ).toBe("2 of 4 say ASHA STORES");
    expect(say("accountTail", [{ accountTail: "XX4521" }, { accountTail: "4521" }])).toBe(
      "Both say 4521",
    );
  });

  it("says so if all agree, if one stands alone, and if nobody found anything", () => {
    expect(
      say("amountPaise", [{ amountPaise: 9000 }, { amountPaise: 9000 }, { amountPaise: 9000 }]),
    ).toBe("All 3 say Rs 90");
    expect(say("amountPaise", [{ amountPaise: 9000 }, {}, {}])).toBe("Only 1 of 3 gives one");
    expect(say("amountPaise", [{ amountPaise: 9000 }, { amountPaise: 90 }, {}])).toBe("No 2 agree");
    expect(say("amountPaise", [{}, {}, {}])).toBe("Nobody gives one");
    expect(say("direction", [{}, {}, { direction: "debit" }])).toBe("2 of 3 say no payment");
  });

  it("names both sides of a tie", () => {
    const values = [9000, 9000, 700, 700].map((amountPaise) => ({ amountPaise }));
    expect(say("amountPaise", values)).toBe("2 say Rs 90, 2 say Rs 7");
  });

  it("leaves out a tool that doesn't report the field or gave no answer", () => {
    expect(
      say("accountTail", [
        { accountTail: "4521" },
        { accountTail: "4521" },
        { offered: ["direction", "amountPaise", "counterparty"] },
        { failed: "crashed" },
      ]),
    ).toBe("Both say 4521");
  });
});

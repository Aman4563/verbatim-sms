import { describe, expect, test } from "vitest";
import { CHECKS, type Check, runChecks } from "../src/core/checks.ts";
import type { Reading } from "../src/core/types.ts";

const nothing: Reading = {
  direction: "none",
  amountPaise: null,
  accountTail: null,
  counterparty: null,
  offered: ["direction", "amountPaise", "accountTail", "counterparty"],
};
const reading = (values: Partial<Reading>): Reading => ({ ...nothing, ...values });
const resultOf = (check: Check, text: string, values: Partial<Reading>) =>
  runChecks(text, reading(values)).find((item) => item.check === check)?.result;

const PAID = "Rs.1,250.50 debited from A/c XX4521 to Asha Stores on 03-Feb-26. Avl Bal Rs.8,000.00";

test("every message gets the four checks, in the same order", () => {
  expect(runChecks(PAID, reading({})).map(({ check }) => check)).toEqual([...CHECKS]);
  expect(runChecks("", reading({})).map(({ result }) => result)).toEqual(
    CHECKS.map(() => "skipped"),
  );
});

test("a right answer passes all four", () => {
  const right = { accountTail: "4521", counterparty: "ASHA STORES", amountPaise: 125050 };
  const results = runChecks(PAID, reading({ direction: "debit", ...right }));
  expect(results.map(({ result }) => result)).toEqual(CHECKS.map(() => "passed"));
});

describe("each value stands in the text", () => {
  test.each<[string, Partial<Reading>]>([
    ["an amount from nowhere", { amountPaise: 99900 }],
    ["an account from nowhere", { accountTail: "9999" }],
    ["a name from nowhere", { counterparty: "Asha Traders" }],
    ["a payment ID with a letter missing", { counterparty: ["asha", "eamplebank"].join("@") }],
  ])("fails for %s", (_, values) => {
    expect(resultOf("in-text", `${PAID}. asha@examplebank`, values)).toBe("failed");
  });
  test.each<[string, string, Partial<Reading>]>([
    ["groups of digits", "Rs.1,23,456 paid", { amountPaise: 12345600 }],
    ["one decimal", "debited by 35.5 on", { amountPaise: 3550 }],
    ["decimals that are zero", "Rs 40 paid", { amountPaise: 4000 }],
    ["Devanagari digits", "खाता XX४५२१ से रु.१,२०० कटे", { amountPaise: 120000, accountTail: "4521" }],
    ["a name in other capitals", "paid to Asha Stores", { counterparty: "asha stores" }],
  ])("passes for %s", (_, text, values) => {
    expect(resultOf("in-text", text, values)).toBe("passed");
  });
});

describe("the digits of the amount survive", () => {
  test("a cut-off amount stands in the text, but isn't whole", () => {
    const cut = { amountPaise: 800 };
    expect(resultOf("in-text", "Rs 899.00 spent at Asha Stores", cut)).toBe("passed");
    expect(resultOf("whole-amount", "Rs 899.00 spent at Asha Stores", cut)).toBe("failed");
  });
  test.each([
    ["cut at a comma", "Rs.1,250.50 debited", 100],
    ["a hundred times too much", "Rs.1,250.50 debited", 12505000],
    ["part of a paisa lost", "Rs.1,250.50 debited", 125000],
    ["the digits of an account", "Rs.90 debited from XX4521", 452100],
  ])("fails for an amount %s", (_, text, amountPaise) => {
    expect(resultOf("whole-amount", text, { amountPaise })).toBe("failed");
  });
  test.each([
    ["no marker", "debited by 420.5 on date 12Jul26", 42050],
    ["a full stop after it", "You paid Rs.300. Thank you", 30000],
    ["a comma after it", "Paid Rs.300, thank you", 30000],
    ["the marker after it", "500 रुपये जमा", 50000],
    ["a slash and a dash", "INR 2000/- debited", 200000],
  ])("passes with %s", (_, text, amountPaise) => {
    expect(resultOf("whole-amount", text, { amountPaise })).toBe("passed");
  });
});

describe("no balance, limit or due beside the amount", () => {
  test("a balance taken for the amount is in the text, and is caught here", () => {
    const wrong = { direction: "debit", amountPaise: 800000 } as const;
    expect(resultOf("in-text", PAID, wrong)).toBe("passed");
    expect(resultOf("whole-amount", PAID, wrong)).toBe("passed");
    expect(resultOf("not-a-balance", PAID, wrong)).toBe("failed");
  });
  test.each([
    ["Avl Lmt: INR 700", "INR 90 spent on card XX4521. Avl Lmt: INR 700"],
    ["Total amount due", "Total amount due Rs 700 by 5 Feb"],
    ["due after the amount", "Rs 700 due on 5 Feb"],
    ["a balance in the same sentence", "Rs 90 paid and balance is Rs 700"],
    ["Hindi", "90 रुपये कटे। शेष राशि रु 700"],
  ])("fails for %s", (_, text) => {
    expect(resultOf("not-a-balance", text, { amountPaise: 70000 })).toBe("failed");
  });
  test.each([
    ["the balance follows", "Rs 700 debited from XX4521, Avl Bal Rs 90"],
    ["the balance follows without a stop", "Rs 700 debited from XX4521 Avl Bal Rs 90"],
    ["the balance comes first", "Avl Bal Rs 90 after Rs 700 paid"],
    ["the balance happens to be the same", "Rs 700 debited from XX4521. Avl Bal Rs 700"],
    ["a word that only contains one", "Rs 700 paid to Balaji Limited"],
  ])("passes if %s", (_, text) => {
    expect(resultOf("not-a-balance", text, { amountPaise: 70000 })).toBe("passed");
  });
});

describe("a completed payment says so", () => {
  const paid = { direction: "debit", amountPaise: 70000 } as const;
  test.each([
    ["declined", "Rs 700 at Asha Stores was declined"],
    ["failed, with a word of completion", "Payment failed. Rs 700 debited will be reversed"],
    ["to come", "Rs 700 will be debited on 5 Feb"],
    ["asked for", "Asha Stores requests Rs 700"],
    ["Hindi, to come", "रु 700 का भुगतान किया जाएगा"],
    ["Hindi, failed", "रु 700 का भुगतान विफल"],
  ])("fails for a payment that is %s", (_, text) => {
    expect(resultOf("completed", text, paid)).toBe("failed");
  });
  test.each([
    ["debited", PAID],
    ["Hinglish", "Aapke khate se Rs 700 kat gaye"],
    ["Hindi", "आपके खाते में 700 रुपये जमा हुए"],
    ["a debit by transfer", "A/C XX4521 has a debit by transfer of Rs 700"],
  ])("passes for %s", (_, text) => {
    expect(resultOf("completed", text, paid)).toBe("passed");
  });
  test("is skipped if the tool says that nothing was paid", () => {
    expect(resultOf("completed", "Rs 700 declined", { direction: "none" })).toBe("skipped");
  });
});

test("an answer that can't be used fails, and no answer is skipped", () => {
  expect(resultOf("whole-amount", PAID, { amountPaise: Number.NaN })).toBe("failed");
  const none = runChecks(PAID, reading({ failed: "threw TypeError", amountPaise: 1 }));
  expect(none.every(({ result }) => result === "skipped")).toBe(true);
});

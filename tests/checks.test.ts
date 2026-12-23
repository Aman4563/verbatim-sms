import { describe, expect, test } from "vitest";
import { CHECKS, type Check, runChecks } from "../src/core/checks.ts";
import type { Reading } from "../src/core/types.ts";
import { type Case, seen, unseen } from "./fixtures/check-messages.ts";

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

describe("every word of the lists counts", () => {
  const amount = { amountPaise: 70000 };
  test.each(
    `Bal,Balance,Avl Bal,Avbl Bal,Avail Bal,Available Balance,A/c Bal,Clear Bal,Total Bal,Current Bal,Limit,
    Credit Limit,Lmt,Avl Lmt,Baki,बैलेंस,शेष,उपलब्ध शेष,लिमिट,सीमा,बाकी,उपलब्ध राशि,Due,Outstanding,बकाया,देय,
    Avl,Avbl,Avail,Available`
      .split(",")
      .map((word) => word.trim()),
  )("%s is a balance, a limit or a sum due", (word) => {
    expect(resultOf("not-a-balance", `Rs 90 paid. ${word}: Rs 700`, amount)).toBe("failed");
  });
  test.each(
    `declined,failed,fails,a failure,fail ho gaya,unsuccessful,rejected,cancelled,canceled,unpaid,dishonoured,
    could not be debited,couldn't be debited,not completed,not processed,not successful,not debited,not credited,
    not received,not paid,not yet paid,not been paid,cannot be completed,cannot be processed,असफल हुआ,विफल हुआ,
    अस्वीकृत हुआ,रद्द हुआ,नहीं हो सका,नहीं हुआ,नहीं हुए,नहीं हुई,नहीं कटे,नहीं किया,nahi hua,nahi hue,nahi hui,
    nahi ho paya,nahi kata,nahi kate`
      .split(",")
      .map((word) => word.trim()),
  )("%s means that it didn't go through", (word) => {
    // A word of completion elsewhere doesn't help.
    const text = `Rs 700 at Asha Stores ${word}. Rs 90 debited`;
    expect(resultOf("completed", text, { direction: "debit" })).toBe("failed");
  });
  test("a returned cheque didn't go through, and returned money did", () => {
    const cheque = "Cheque no 000123 returned. Rs 90 debited";
    expect(resultOf("completed", cheque, { direction: "debit" })).toBe("failed");
    const money = "Rs 90 returned and credited to your account";
    expect(resultOf("completed", money, { direction: "credit" })).toBe("passed");
  });
  test.each(
    `debited,credited,spent,paid,sent,received,withdrawn,deposited,transferred,trf,deducted,charged,collected,
    refunded,reversed,added,debit by transfer,credit by transfer,successful,successfully,completed,processed,
    done,kat gaya,kat gaye,kat gayi,kate,kata,bheje,bheja,mile,mila,aye,aaye,aaya,aa gaya,aa gaye,aa gayi,jama,
    nikale,nikala,diye,diya,hue,hua,hui,ho gaya,ho gaye,ho gayi,ho gae,डेबिट,क्रेडिट,जमा,निकाले,निकाली,भेजे,भेजा,
    मिले,मिला,प्राप्त,कटे,कट गए,कट गये,कट गया,कट गयी,काटे,काटा,भुगतान,आए,आये,आया,दिए,दिये,दिया,हुए,हुआ,हो गए,
    हो गये,हो गया,हो गयी`
      .split(",")
      .map((word) => word.trim()),
  )("%s means that it was completed", (word) => {
    expect(resultOf("completed", `Rs 700 ${word}`, { direction: "debit" })).toBe("passed");
  });
  test.each(["Transaction", "Txn", "Purchase", "Withdrawal", "Cash withdrawal", "Spend"])(
    "%s of an amount was completed, unless a password or a request names it",
    (word) => {
      const text = `${word} of Rs 700 at Asha Stores`;
      expect(resultOf("completed", text, { direction: "debit" })).toBe("passed");
      for (const ask of ["OTP for", "Approve", "Confirm", "Requested:", "Pending:", "Password for"])
        expect(resultOf("completed", `${ask} ${text}`, { direction: "debit" })).toBe("failed");
    },
  );
  test.each([
    ["1 thousand", 100000],
    ["1.5 हजार", 150000],
    ["2 Lakh", 20000000],
    ["2 lac", 20000000],
    ["1.5 लाख", 15000000],
    ["1 crore", 1000000000],
    ["1 करोड़", 1000000000],
  ])("Rs %s is one amount", (written, amountPaise) => {
    expect(resultOf("whole-amount", `Rs ${written} paid`, { amountPaise })).toBe("passed");
  });
  test.each(
    `Ref,Reference,RRN,UTR,Txn ID,Transaction no,UPI,IMPS,NEFT,RTGS,Order,Bill,Invoice,OTP,code,Call,SMS,A/c,Ac,Acct,
    Account,Card,Khata,खाता,खाते,संदर्भ,रेफ,card ending,5 Mar`
      .split(",")
      .map((word) => word.trim()),
  )("a number after %s isn't an amount", (word) => {
    expect(resultOf("whole-amount", `Rs 90 paid. ${word} 700`, amount)).toBe("failed");
  });
});

describe("the smaller words around an amount count too", () => {
  const list = (words: string) => words.split(",").map((word) => word.trim());
  const amount = { amountPaise: 70000 };
  const paid = { direction: "debit" } as const;

  test.each(list("Rs,Re,INR,Rupees,Rupee,₹,₨,रु,रू,रुपये,रुपए,Amt,Amount,राशि"))(
    "%s marks an amount, even after a word for other numbers",
    (marker) => {
      expect(resultOf("whole-amount", `Rs 90 paid. Ref ${marker} 700`, amount)).toBe("passed");
    },
  );
  test.each(list("Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec"))(
    "a number beside %s is a date",
    (month) => {
      expect(resultOf("whole-amount", `Rs 90 paid 7 ${month}`, { amountPaise: 700 })).toBe(
        "failed",
      );
      expect(resultOf("whole-amount", `Rs 90 paid ${month} 7`, { amountPaise: 700 })).toBe(
        "failed",
      );
    },
  );
  test.each(list("Ref number,Card ending in,Card ending with,खाता नंबर,खाता संख्या,Ref no"))(
    "a number after %s isn't an amount",
    (words) => {
      expect(resultOf("whole-amount", `Rs 90 paid. ${words} 700`, amount)).toBe("failed");
    },
  );
  test.each(list("700 is the OTP,700 is your OTP,700 as OTP,700 is OTP"))("%s", (text) => {
    expect(resultOf("whole-amount", `${text} for paying Rs 90`, amount)).toBe("failed");
  });

  test.each(list("payment,transaction,txn,purchase,withdrawal,transfer,refund,debit,credit"))(
    "a balance after a %s is about the balance, or about that amount",
    (deal) => {
      expect(resultOf("not-a-balance", `Bal after ${deal} of Rs 700`, amount)).toBe("passed");
      for (const verb of [" is", " are", " now", " hai", " है", ":", " =", " -"])
        expect(resultOf("not-a-balance", `Bal after ${deal}${verb} Rs 700`, amount)).toBe("failed");
    },
  );
  test("the balance of a credit card is a balance, and its limit too", () => {
    for (const text of ["Outstanding on credit card Rs 700", "Bal within credit limit Rs 700"])
      expect(resultOf("not-a-balance", text, amount)).toBe("failed");
  });
  test.each(list("is,are,was,now,still,the,your,is the total,is min,is minimum,है"))(
    "an amount that %s due is a sum due",
    (words) => {
      expect(resultOf("not-a-balance", `Rs 700 ${words} due`, amount)).toBe("failed");
    },
  );
  test.each(
    list(
      "has been debited,have been paid,was debited,is debited,successfully debited,/- has been debited",
    ),
  )("a limit or a due before an amount that %s doesn't matter", (words) => {
    expect(resultOf("not-a-balance", `Min balance charge Rs 700 ${words}`, amount)).toBe("passed");
  });
  test.each(
    list(
      `Bal Rs 90,and Bal Rs 90,& Bal Rs 90,और शेष रु 90,aur Bal Rs 90,the Bal Rs 90,your Bal Rs 90,ab Bal Rs 90,
      now Bal Rs 90,new Bal Rs 90,Bal is Rs 90,Bal now Rs 90,Bal hai Rs 90,शेष है रु 90,Bal in A/c XX4521 Rs 90,
      Bal 90,Bal is 90,Bal now 90,(Bal Rs 90),[Bal: Rs 90]`,
    ),
  )('"%s" after an amount belongs to the next one', (next) => {
    expect(resultOf("not-a-balance", `Paid Rs 700 ${next}`, amount)).toBe("passed");
  });
  test.each(["Bal is low, paid Rs 700", "शेष कम है। रु 700 कटे", "Bal is low. Rs 700 paid"])(
    "a balance before a stop isn't about the amount after it: %s",
    (text) => {
      expect(resultOf("not-a-balance", text, amount)).toBe("passed");
    },
  );
  test.each(
    list(
      "Avl. Bal. Rs. 700,Avbl. Bal. Rs 700,Avl. Lmt. Rs 700,Bal. in A/c no. 4521: Re. 700,शेष रु. 700,शेष रू. 700",
    ),
  )("a full stop that shortens a word is no stop: %s", (text) => {
    expect(resultOf("not-a-balance", text, amount)).toBe("failed");
  });

  test.each(
    list("order,booking,ticket,trip,purchase,transfer,debit,mandate,payment,txn,transaction"),
  )("a failed %s can be the reason for a refund", (thing) => {
    for (const start of [
      "for",
      "against",
      "of",
      "from",
      "on",
      "towards",
      "for a",
      "for an",
      "for the",
    ])
      expect(
        resultOf("completed", `Rs 700 credited ${start} failed ${thing}`, { direction: "credit" }),
      ).toBe("passed");
  });
  test.each(list("as the txn failed,because the txn failed,since the txn failed"))(
    "%s is a reason",
    (reason) => {
      expect(resultOf("completed", `Rs 700 credited ${reason}`, { direction: "credit" })).toBe(
        "passed",
      );
    },
  );
  test.each(list("If,In case,Agar,Yadi,अगर,यदि"))('what follows "%s" has not happened', (word) => {
    expect(resultOf("completed", `Rs 700 paid. ${word} it failed call us`, paid)).toBe("passed");
    expect(resultOf("completed", `${word} Rs.700 debited call us`, paid)).toBe("failed");
  });
  test.each(
    list(
      `will be debited,shall be debited,would be debited,to be debited,can be debited,may be debited,must be debited,
      will get debited,will be auto debited,will be withdrawn,will soon be paid,debit ho jayega,kat jayegi,
      kat jayenge,jama ho jaega,jama ho jaegi,kat jaenge,debited hoga,jama hogi,jama honge,जमा हो जाएगा,जमा हो जाएगी,
      जमा हो जाएंगे,जमा हो जाएँगे,जमा हो जायेगा,जमा हो जायेंगे,जमा होगा,जमा होगी,जमा होंगे`,
    ),
  )("%s is still to come", (words) => {
    expect(resultOf("completed", `Rs 700 ${words}`, paid)).toBe("failed");
  });
  test.each(
    list(
      "OTP,One time password,One-time password,code,PIN,password,Requests,Initiated,Due,Attempt,ओटीपी",
    ),
  )("%s with a purchase isn't a payment", (word) => {
    const text = `${word} 4321 purchase of Rs 700`;
    expect(resultOf("completed", text, paid)).toBe("failed");
    expect(resultOf("completed", text.replace(" of ", " for "), paid)).toBe("failed");
  });
  test("a purchase for an amount was completed too", () => {
    expect(resultOf("completed", "Purchase for Rs 700 at Asha Stores", paid)).toBe("passed");
  });
  test("could not be, not be and cannot be", () => {
    for (const words of ["not be processed", "not yet been credited", "cannot be processed"])
      expect(resultOf("completed", `Rs 90 debited. Rs 700 ${words}`, paid)).toBe("failed");
  });
});

describe("messages written to try the checks", () => {
  const answer = ({ direction, rupees, account, name }: Case) =>
    reading({
      direction,
      amountPaise: rupees === null ? null : Math.round(rupees * 100),
      accountTail: account ?? null,
      counterparty: name ?? null,
    });
  test.each([...seen, ...unseen])("$text ($rupees)", (item) => {
    const failed = runChecks(item.text, answer(item))
      .filter(({ result }) => result === "failed")
      .map(({ check }) => check);
    if (item.caught === undefined) expect(failed).toEqual([]);
    else expect(failed).toContain(item.caught);
  });
});

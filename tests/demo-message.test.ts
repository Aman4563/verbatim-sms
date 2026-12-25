/** What the page does to a message before a tool reads it, and what it says about the readings. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { Message, Reading } from "../src/core/types.ts";
import { agreementOn } from "../web/frame/agree.ts";
import { cut, LONGEST, showsTwoPayments } from "../web/frame/message.ts";
import { forTools, HIDDEN, hideCode, hideInSender, senderForTools } from "../web/frame/password.ts";

const messages = readFileSync("data/dev.jsonl", "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);

/** How people and banks write one. A letter in front, as in the third row, may stay. */
const SHAPES = [
  ["738291", "7382", "73829164", "७३८२९१"],
  ["7382 9164", "738 291", "73 82 91", "7 3 8 2 9 1"],
  ["738-291", "7382-9164", "7-3-8-2-9-1", "G-738291"],
  ["7382 91", "73 8291", "738 2916", "73829 16", "7 382 91", "7382-91", "7382 - 91"],
  ["*738291*", "*7382*", "7*3*8*2*9*1", '"738291"'],
  ["A7X9K2", "7X9K2A", "a7x9k2"],
].flat();
/** The password stands at the §. */
const WORDINGS = [
  "§ is your verification code",
  "Your code is §",
  "OTP is §",
  "OTP: § for Rs 500.00 at ASHA STORES, card xx1353.",
  "§ is the OTP for Rs 500.00 at a shop, card xx1353. Valid for 10 minutes.",
  "Dear customer § is your one-time password. Valid till 12:30 on 03/10/2026.",
  "Your one time password for a/c XX1353 is §.Do not share it.",
  "Use § to log in. Never share this code. Not you? Call 1800 123 4567.",
  "Your new password is §",
  "PIN: §",
  "Rs.1200 bhejne ka OTP § hai",
  "Aapka code hai §. Kisi ko na batayein.",
  "§ daal kar Rs 500 ka payment confirm karein. Card ...1570. CODE KISI KO MAT DEIN.",
  "आपका ओटीपी § है, राशि ₹5000",
  "§ डालकर ₹500 के भुगतान की पुष्टि करें। कार्ड x9887। यह कोड गोपनीय रखें।",
  "आपका पासवर्ड § है",
  "सत्यापन कोड: §",
  // Some never name it.
  "Use § to log in to NetBanking",
  "NetBanking login ke liye § daalein",
  // A currency stands beside it, and it belongs to another number.
  "Your OTP is § Rs 500 at ASHA STORES",
  "OTP: §\nINR 5000 at ASHA STORES",
  "OTP for a payment at ASHA STORES is § EUR 20.00",
  "Your login code for ASHA: § USD 35",
  "Aapka OTP hai § rupaye 500 ke liye",
  "आपका ओटीपी § ₹500 के लिए है",
  "OTP § rupaye nikalne ke liye hai",
  // Nothing about a payment makes these an amount.
  "OTP EUR §",
  "OTP is Rs §",
  "OTP: $ §",
  "Use § debited card OTP",
  "Use § credited to log in",
  "§ debited is not an OTP",
  "§ jama hai, OTP kisi ko na dein",
  "§ का भुगतान ओटीपी है",
  // Nor does an account in the same sentence.
  "OTP for card 4521 is § debited",
  "Use § credited to log in to a/c XX4521",
  "§ jama hai, card 4521, OTP kisi ko na dein",
  "OTP:\n§ debited from a/c XX4521",
  "§ rupaye is your OTP",
  "Your code for ASHA is § rupaye",
  "§ EUR 20.00 is your OTP",
  // The word before it would make any other number an account, a card, a limit or a phone number.
  "Use this code to verify your account: §",
  "OTP to activate your new debit card: §",
  "OTP to increase your credit card limit is §",
  "OTP to link your mobile number: §",
  // Not every full stop ends a sentence.
  "OTP for card no. 4521 is § debited",
  "Your code for a/c no. XX4521 is § rupaye",
  "OTP for a/c. XX4521 is § debited",
  "OTP for Rs. 500 at ASHA Ltd. is § debited",
  "3500 Rs § is your OTP",
  "OTP for a payment of 3500 Rs. §",
  "Amount is 3500 Rs. § is your OTP",
  // Said of money, "jama" means that it came in. Here it means "send in".
  "Login ke liye § jama karein. Kisi ko na batayein.",
  "लॉगिन के लिए § जमा करें। किसी को न बताएं।",
  // A kind of card, and no rupees.
  "OTP for RuPay: §",
  "पासवर्ड संख्या §",
  "नेटबैंकिंग में लॉगिन के लिए § डालें",
];
/** Payments, worded in ways that no message of ours has. */
const PAYMENTS = [
  "Khate 7781 se 1250 rupaye kate. ASHA STORES ko UPI se bheje.",
  "Khate 7781 se 1250 rupay kat gaye.",
  "Aapke khate XX7781 mein 1250 jama hue.",
  "Khata 7781: 1250 jama. RAVI KUMAR se.",
  "EUR 1250 spent on card XX7781 at ASHA STORES.",
  "USD 1250 spent on card XX7781 at ASHA STORES.",
  "AED 1250 or GBP 1250 spent on card no. 7781.",
  "1250 debited from A/c XX7781 to ASHA STORES.",
  "1250 credited to A/c XX7781 by RAVI KUMAR.",
  "आपके खाता संख्या 7781 से ₹1250 कटे।",
  "कार्ड संख्या 7781 से 1250 रुपया खर्च हुआ।",
  "1250 रुपयों का भुगतान खाते 7781 से हुआ।",
  "आपके खाते XX7781 से 1250 का भुगतान आशा स्टोर्स को हुआ।",
  "आपके खाते XX7781 में 1250 जमा हुए।",
  "आपके खाते XX7781 से 1250 निकाले गए।",
  // A currency between two numbers.
  "A/c XX7781 INR 1250 debited to ASHA STORES.",
  "On 05-01-26 Rs 1250 spent on card x7781.",
  "Ref 612345678901 Rs 1250 paid from a/c 7781.",
  "1250 rupaye 05-01-26 ko khate 7781 se kate.",
  "Aapke khate 7781 se 1250 rupaye UPI se gaye hai.",
  "1250 debited from your a/c.",
];
/** Banks put such a line under payments too. */
const WARNINGS = [
  "Never share your OTP, PIN or password with anybody.",
  "Do not share OTP/PIN/CVV. Not you? Call 1800 123 4567 or SMS BLOCK 1234 to 56161.",
  "OTP kisi ko na batayein.",
  "Log in to NetBanking to see more.",
  "अपना ओटीपी या पिन किसी को न बताएं।",
];

describe("a one-time password", () => {
  it.each(WORDINGS)("is hidden, however it is written: %s", (wording) => {
    const at = wording.indexOf("§");
    for (const shape of SHAPES) {
      const text = wording.replace("§", shape);
      const hidden = hideCode(text);
      const secret = hidden.slice(at, at + shape.length);
      expect([text, secret]).toEqual([text, secret.replace(/(?<!^)[\p{L}\p{N}]|^\p{N}/gu, HIDDEN)]);
      expect(secret).toContain(HIDDEN);
      // All else stays, and keeps its place.
      expect(hidden).toBe(text.slice(0, at) + secret + text.slice(at + shape.length));
    }
  });

  it.each([
    ["*738291* is your verification code", "*●●●●●●* is your verification code"],
    ["Your code is 738291", "Your code is ●●●●●●"],
    ["OTP is 7382 9164", "OTP is ●●●● ●●●●"],
    ["OTP is A7X9K2", "OTP is ●●●●●●"],
    ["OTP482913 for INR 1,200", "OTP●●●●●● for INR 1,200"],
    ["Your code is 738291.Valid for 5 min", "Your code is ●●●●●●.Valid for 5 min"],
    ["PIN: asha@123", "PIN: ●●●●@●●●"],
    ["CVV 482, card 4521", "CVV ●●●, card 4521"],
    ["सीवीवी संख्या 482", "सीवीवी संख्या ●●●"],
    ["OTP 7391 64 for Rs 500 till 12:30", "OTP ●●●● ●● for Rs 500 till 12:30"],
    ["OTP 739164 10 min valid. Rs 500", "OTP ●●●●●● 10 min valid. Rs 500"],
    ["Rs 500 739164 is your code", "Rs 500 ●●●●●● is your code"],
    ["a/c XX4521 7391 64 is your code", "a/c XX4521 ●●●● ●● is your code"],
    ["Aapka UPI PIN 4821 hai", "Aapka UPI PIN ●●●● hai"],
    ["https://bank.example/login?otp=738291", "https://bank.example/login?otp=●●●●●●"],
    [
      "OTP for card 4521 at a shop on 05-01-26 is 482913",
      "OTP for card 4521 at a shop on 05-01-26 is ●●●●●●",
    ],
    ["OTP for txn of 2000 at ASHA is 482913", "OTP for txn of 2000 at ASHA is ●●●●●●"],
    // The sentence has its password, so the other number isn't one.
    ["482913 is the OTP for a/c no: 4521", "●●●●●● is the OTP for a/c no: 4521"],
    ["OTP for card no: 4521 is 482913", "OTP for card no: 4521 is ●●●●●●"],
  ])("goes, and what stands around it stays: %s", (text, wanted) => {
    expect(hideCode(text)).toBe(wanted);
  });

  it.each([
    "A/c no: 4521 is safe if you never share your OTP",
    "Log in to see what your a/c no: 4521 got",
    "OTP verified on: 05-01-26",
    "OTP verified for the card ending: XX4521",
    "OTP verified for a payment, ref no: 612345678901",
    "OTP verified for a payment, amount: 1,250",
    "OTP verified for a payment, amount: 1250.00",
    "OTP verified for a payment, amount: Rs1250",
    "OTP verified for a payment, amount: 1250 Rs",
    "PIN changed, helpline: 1800 123 4567",
  ])("isn't seen in a number that is clearly something else: %s", (text) => {
    expect(hideCode(text)).toBe(text);
  });

  it("is hidden in every message of ours that has one, and nothing else is hidden in any", () => {
    for (const { kind, text } of messages) {
      const hidden = [...hideCode(text)].filter((sign) => sign === HIDDEN).length;
      expect([text, hidden]).toEqual([text, kind === "otp" ? 6 : 0]);
    }
  });

  it("takes no amount and no account out of a payment, even if the bank warns about passwords in it", () => {
    let looked = 0;
    for (const { gold, text } of messages) {
      if (gold.direction === "none") continue;
      for (const warning of WARNINGS)
        for (const whole of [`${text} ${warning}`, `${text}\n${warning}`, `${warning} ${text}`]) {
          const from = whole.indexOf(text);
          // Nothing else goes either, such as a reference or a date.
          expect([whole, hideCode(whole)]).toEqual([whole, whole]);
          for (const spans of [gold.spans.amountPaise, gold.spans.accountTail])
            for (const { start, end } of spans ?? []) {
              expect(whole.slice(from + start, from + end)).toMatch(/\p{N}/u);
              looked += 1;
            }
        }
    }
    expect(looked).toBeGreaterThan(5000);
  });

  it.each(PAYMENTS)("takes nothing out of a payment that is worded like this: %s", (text) => {
    for (const warning of WARNINGS)
      for (const whole of [`${text} ${warning}`, `${text}\n${warning}`, `${warning} ${text}`])
        expect(hideCode(whole)).toBe(whole);
  });

  it("stays hidden if the text is looked at again, as at every key", () => {
    for (const wording of WORDINGS)
      for (const shape of SHAPES) {
        const once = hideCode(wording.replace("§", shape));
        expect(hideCode(once)).toBe(once);
      }
  });

  it("is hidden if it is typed key by key", () => {
    const typed = (text: string) => [...text].reduce((shown, key) => hideCode(shown + key), "");
    expect(typed("OTP is 739164 for Rs.500.00")).toBe("OTP is ●●●●●● for Rs.500.00");
    expect(typed("73916402 is your OTP for Rs 5000 on card 4521")).toBe(
      "●●●●●●●● is your OTP for Rs 5000 on card 4521",
    );
    for (const wording of WORDINGS)
      for (const shape of SHAPES) {
        const at = wording.indexOf("§");
        const secret = typed(wording.replace("§", shape)).slice(at, at + shape.length);
        expect([wording, shape, /\p{N}/u.test(secret)]).toEqual([wording, shape, false]);
      }
  });

  it("never reaches a tool: it gets zeros, and all other text as it is", () => {
    const text = "482913 is the OTP for Rs 500.00";
    expect(forTools(hideCode(text))).toBe("000000 is the OTP for Rs 500.00");
    expect(forTools(hideCode("Your code is A7X9K2"))).toBe("Your code is 000000");
    // In a message without any such word, the sign is somebody's own.
    expect(forTools(hideCode("● Rs 500.00 paid"))).toBe("● Rs 500.00 paid");
    for (const message of messages.filter(({ kind }) => kind !== "otp"))
      expect(forTools(hideCode(message.text))).toBe(message.text);
  });
});

describe("the field for the sender", () => {
  it.each([
    ["738291 is your OTP", "●●●●●● is your OTP"],
    ["OTP is A7X9K2", "OTP is ●●●●●●"],
    // The word that tells what it is may be cut off here.
    ["Dear customer, 738291 is your ", "Dear customer, ●●●●●● is your "],
    ["738291", "●●●●●●"],
    ["7382 9164", "●●●● ●●●●"],
  ])("holds no password either: %s", (text, wanted) => {
    expect(hideInSender(text)).toBe(wanted);
    expect(hideInSender(wanted)).toBe(wanted);
    expect(senderForTools(wanted)).toBe(wanted.trim().replaceAll(HIDDEN, "0"));
  });

  it("keeps the sender of every message of ours, also while it is typed", () => {
    for (const { sender } of messages) {
      const typed = [...sender].reduce((shown, key) => hideInSender(shown + key), "");
      expect([hideInSender(sender), typed]).toEqual([sender, sender]);
      expect(senderForTools(sender)).toBe(sender === "" ? null : sender);
    }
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

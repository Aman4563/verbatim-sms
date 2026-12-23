/**
 * Messages for the four checks, with an answer that a tool could give. All were written for this, before the
 * checks were changed to handle them, and none was taken from our test messages.
 *
 * `seen` was used while changing the word lists. `unseen` was run once, after they were closed.
 * One verb ending was added later, for a gap that another test found, and the results stayed the same.
 */
import type { Check } from "../../src/core/checks.ts";
import type { Direction } from "../../src/core/types.ts";

export interface Case {
  text: string;
  direction: Direction;
  rupees: number | null;
  account?: string;
  name?: string;
  /** The check that should fail. Without one the answer is right, and all should pass. */
  caught?: Check;
}

const right = (
  direction: Direction,
  rupees: number | null,
  text: string,
  rest: Pick<Case, "account" | "name"> = {},
): Case => ({ text, direction, rupees, ...rest });
const wrong = (
  caught: Check,
  direction: Direction,
  rupees: number | null,
  text: string,
  rest: Pick<Case, "account" | "name"> = {},
): Case => ({ text, direction, rupees, caught, ...rest });

export const seen: Case[] = [
  // Failure words that are about something else.
  right(
    "credit",
    640,
    "Rs.640.00 refunded to your card XX2210 for failed txn at Meera Books on 04-Mar.",
  ),
  right("credit", 85, "Rs.85 has been reversed to A/c XX2210 as your UPI txn failed on 04-Mar."),
  right(
    "credit",
    1299,
    "INR 1,299.00 credited to A/c XX2210 against your cancelled order at Meera Books.",
  ),
  right("debit", 300, "Rs.300 debited from A/c XX2210. If not done by you, call 1800 000 0000."),
  right(
    "debit",
    300,
    "Rs.300 paid to Meera Books. If the payment failed at the shop, money returns in 3 days.",
  ),
  right("debit", 450, "Sent Rs.450 to REJECTED CLOTHING CO from A/c XX2210", {
    name: "REJECTED CLOTHING CO",
  }),
  // Words of completion.
  right("debit", 220, "Transaction of Rs.220.00 on card XX2210 at Meera Books on 04-Mar-26."),
  right(
    "debit",
    999,
    "Purchase of INR 999.00 at Meera Books using card XX2210. Avl Lmt INR 20,000",
  ),
  right("debit", 75, "Txn of Rs 75 done at Meera Books via UPI. Ref 600000000001"),
  right("debit", 2000, "Cash withdrawal of Rs.2,000 at ATM on 04-Mar. Avl Bal Rs.5,100.00"),
  right("debit", 150, "Aapke khate XX2210 se Rs.150 debit hue hain. Bal Rs.900"),
  right("debit", 150, "Meera Books ko Rs.150 transfer ho gaye"),
  right("credit", 150, "Aapke khate XX2210 mein Rs.150 credit hue"),
  right("debit", 150, "आपके खाते XX2210 से 150 रुपये कट गए"),
  right("credit", 150, "मीरा से आपके खाते में रु 150 आए"),
  right("debit", 150, "आपने मीरा बुक्स को रु 150 दिए"),
  // Where the words of a balance end.
  right("debit", 700, "A/c XX2210 debited by Rs.700 Avl Bal Rs.9,000"),
  right("debit", 700, "Paid Rs.700 (Bal Rs.900) from wallet"),
  right("debit", 3000, "EMI due of Rs.3,000 has been debited from A/c XX2210"),
  right("credit", 1500, "Rs.1,500 received towards your outstanding on card XX2210"),
  right("debit", 590, "Charges for low average balance Rs.590.00 debited from A/c XX2210"),
  // Ways to write an amount.
  right("credit", 1, "Re.1 credited to A/c XX2210 for account check"),
  right("debit", 700, "UPI debit from A/c XX2210 Amt:700.00 paid to Meera Books"),
  right("debit", 150000, "Rs 1.5 lakh transferred from A/c XX2210 to Meera Books"),
  // Misses: a balance or a limit.
  wrong(
    "not-a-balance",
    "credit",
    9000,
    "Rs.50 credited. Avl Bal in A/c XX2210 as on 04-Mar-26 is Rs.9,000",
  ),
  wrong("not-a-balance", "debit", 9000, "Rs.50 debited from A/c XX2210. Available: Rs.9,000"),
  wrong("not-a-balance", "debit", 9000, "रु 50 कटे। उपलब्ध राशि रु 9,000"),
  wrong(
    "not-a-balance",
    "debit",
    9000,
    "Rs.50 spent on card XX2210. Total outstanding on credit card Rs.9,000",
  ),
  wrong("not-a-balance", "debit", 9000, "Rs.50 debited. Bal after this txn is Rs.9,000"),
  wrong(
    "not-a-balance",
    "debit",
    9000,
    "Rs.9,000 is your available balance after Rs.50 was debited",
  ),
  // Misses: other values.
  wrong("in-text", "debit", 50, "Rs.50 debited from A/c XX2210", { account: "XXXX" }),
  wrong("whole-amount", "debit", 600000000001, "Rs.50 debited from A/c XX2210. Ref 600000000001"),
  wrong("whole-amount", "debit", 2210, "Rs.50 debited from A/c 2210"),
  wrong("whole-amount", "debit", 1.5, "Rs 1.5 lakh transferred from A/c XX2210"),
  // Misses: not completed.
  wrong("completed", "debit", 50, "Txn of Rs.50 at Meera Books declined"),
  wrong("completed", "debit", 50, "4321 is the OTP for transaction of Rs.50 at Meera Books"),
  wrong(
    "completed",
    "debit",
    50,
    "Payment failed. If Rs.50 was debited, it will come back in 3 days",
  ),
  wrong("completed", "debit", 50, "Aapka Rs.50 ka payment fail ho gaya"),
  wrong("completed", "debit", 50, "Kal aapke khate se Rs.50 kat jayenge"),
  wrong("completed", "debit", 50, "आपके खाते से रु 50 कल कट जाएंगे"),
];

export const unseen: Case[] = [
  right("credit", 410, "Refund of Rs.410.00 for your declined transaction credited to A/c XX7731."),
  right(
    "credit",
    60,
    "Rs 60.00 reversed in A/c XX7731 because the ATM transaction was unsuccessful.",
  ),
  right(
    "credit",
    2350,
    "Dear Customer, INR 2,350 has been credited to card XX7731 for the cancelled booking.",
  ),
  right(
    "debit",
    95,
    "UPI payment of Rs.95 to Kaveri Tea is successful. Not done by you? Call 1800 000 0000",
  ),
  right(
    "debit",
    180,
    "Card XX7731 used: Txn of INR 180.00 at Kaveri Tea on 09/03/26. Avl limit: INR 41,000.00",
  ),
  right(
    "debit",
    5000,
    "Cash withdrawal of Rs 5,000 from A/c XX7731 on 09-Mar. Avbl Bal: Rs 12,400",
  ),
  right("debit", 1100, "Purchase of Rs.1,100.00 made on your debit card XX7731 at Kaveri Tea"),
  right("debit", 40, "Kaveri Tea ko Rs 40 bhej diye gaye hain. Ref 600000000002"),
  right("credit", 800, "Aapke account XX7731 me Rs 800 aa gaye hain"),
  right("debit", 65, "खाता XX7731 से ₹65 का भुगतान हो गया। शेष ₹1,020"),
  right("credit", 5600, "आपके खाते XX7731 में ₹5,600 जमा हो गए हैं"),
  right("debit", 230, "₹230 debited from A/c XX7731 Bal: ₹1,870 as on 09-03-26"),
  right(
    "debit",
    18500,
    "Your credit card bill due of Rs.18,500 was paid from A/c XX7731 on 09-Mar",
  ),
  right("debit", 250000, "Rs.2.5 lakh sent by RTGS from A/c XX7731 to Kaveri Tea"),
  right("credit", 1, "Your A/c XX7731 is credited with Re 1.00 by Kaveri Tea"),
  right(
    "debit",
    349,
    "Autopay: Rs.349.00 deducted for Kaveri Plus from A/c XX7731. Next due 09-Apr",
  ),
  wrong(
    "not-a-balance",
    "debit",
    12400,
    "Rs 90 paid from A/c XX7731. Balance as of 09-Mar-26 in your account: Rs 12,400",
  ),
  wrong(
    "not-a-balance",
    "debit",
    41000,
    "INR 180 spent on card XX7731. Available credit limit now INR 41,000",
  ),
  wrong("not-a-balance", "debit", 1020, "₹65 डेबिट हुए। खाते में उपलब्ध शेष ₹1,020 है"),
  wrong(
    "not-a-balance",
    "debit",
    6200,
    "Statement for card XX7731: total due Rs.6,200, minimum due Rs.310",
  ),
  wrong("not-a-balance", "credit", 1870, "Rs 50 aapke khate mein aaye. Ab balance hai Rs 1,870"),
  wrong(
    "whole-amount",
    "debit",
    600000000002,
    "Rs.65 sent to Kaveri Tea. UPI Ref No: 600000000002",
  ),
  wrong("whole-amount", "debit", 7731, "Rs.65 debited from card ending 7731"),
  wrong("in-text", "debit", 65, "Rs.65 debited from your account", { account: "XX" }),
  wrong("completed", "debit", 95, "Payment of Rs.95 to Kaveri Tea could not be completed"),
  wrong("completed", "debit", 95, "Use 5521 as OTP for purchase of Rs.95 at Kaveri Tea"),
  wrong("completed", "debit", 349, "Rs.349 for Kaveri Plus will get debited on 09-Apr"),
  wrong("completed", "debit", 95, "Kaveri Tea has requested Rs.95 from you. Approve in the app"),
  wrong("completed", "credit", 410, "Your refund of Rs.410 will reach your account in 5 days"),
  wrong("completed", "debit", 95, "₹95 का भुगतान नहीं हो सका"),
];

import type { Family } from "../../build.ts";
import { credit, debit } from "../../slots.ts";
import { bankNames } from "../../values.ts";

const common = { split: "dev", lang: "en", banks: bankNames("dev") } as const;

/** Payments, in English. */
export const ENGLISH: Family[] = [
  {
    ...common,
    id: "en-upi-terse",
    root: "en-upi-terse",
    kind: "upi",
    money: "food",
    template:
      "UPI/{=Paid} INR {amount} to {shop|upper} frm A/c x{acct.4}, {time|HH:mm} {date|dd-MM-yy}. RRN {ref}. Dispute? Ring {help} -{bank.short}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-lines",
    root: "upi-lines",
    kind: "upi",
    money: "person",
    template:
      "Money {=sent}\nRs.{amount|short} to {person}\nUPI ID: {person.vpa}\nFrom: {bank.short} *{acct.4}\n{date|dd Mmm}, {time|h:mm a}\nUPI txn {ref}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-string",
    root: "en-upi-string",
    kind: "upi",
    money: "grocery",
    template:
      "{=Dr.} INR {amount|plain} A/c ..{acct.3} {date|ddMmmyy} {time|HH:mm:ss}. UPI/DR/{ref}/{shop|upper}/{shop.vpa}/order. Bal INR {balance}CR. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-qr",
    root: "en-upi-qr",
    kind: "upi",
    money: "grocery",
    template:
      "UPI QR PYMT {date|dd/MM}: {amount|plain-short} {=DEBITED}, A/C X{acct.2}, PAID TO {shop.vpa}. REPORT MISUSE AT {phone}. {bank.short|upper}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-received",
    root: "upi-received",
    kind: "upi",
    money: "person",
    template:
      "{person} {=sent you} Rs {amount} by UPI. It is in your {bank.short} account ending {acct.4} now. {date|d Mmm yyyy}, ref {ref}",
    gold: credit,
  },
  {
    ...common,
    id: "en-upi-received-terse",
    root: "upi-credit",
    kind: "upi",
    money: "transfer",
    template:
      "Ac XX{acct.3} {=CR} INR {amount|plain} {date|dd/MM/yy} {time|HH:mm} BY UPI FRM {person.vpa} REF:{ref} CLR BAL:INR {balance|plain} {bank|upper}",
    gold: credit,
  },
  {
    ...common,
    id: "en-credit-card",
    root: "credit-card",
    kind: "card",
    money: "retail",
    template:
      "Your {bank.short} Credit Card ({card.4}) was {=charged} Rs. {amount} by {shop|upper} on {date|dd/MM/yyyy} {time|HH:mm} hrs. Credit left: Rs. {available}. Something wrong? Text HOTLIST {card.4} to {phone}",
    gold: debit,
  },
  {
    ...common,
    id: "en-debit-card-pos",
    root: "en-debit-card-pos",
    kind: "card",
    money: "counter",
    template:
      "Debit Card xx{card.4} {=used} for Rs.{amount} @ {shop|upper} (POS), {date|ddMMMyy} {time|HH:mm}. Linked SB A/c xx{acct.4} bal is Rs.{balance}. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-card-lines",
    root: "en-card-lines",
    kind: "card",
    money: "travel",
    template:
      "{=Spent}: INR {amount|short}\nCard: {bank.short} xx{card.4}\nAt: {shop}\nOn: {date|dd-Mmm}, {time|h:mm A}\nDon't recognise it? Lock the card in the app.",
    gold: debit,
  },
  {
    ...common,
    id: "en-card-online",
    root: "en-card-online",
    kind: "card",
    money: "retail",
    template:
      "Alert: e-com purchase {date|yyyy-MM-dd} {time|HH:mm:ss}, merchant {shop}, value Rs {amount|plain}, {=debited} to card no. XXXX XXXX XXXX {card.4}. Queries {help}. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-atm",
    root: "atm",
    kind: "atm",
    money: "cash",
    template:
      "Rs {amount|short} cash {=withdrawn}, {place} ATM, {date|dd Mmm} {time|HH:mm}. A/c **{acct.4} now at Rs {balance}. Machine didn't pay out? Tell us within 5 days: {help}. {bank.short}",
    gold: debit,
  },
  {
    ...common,
    id: "en-atm-terse",
    root: "en-atm-terse",
    kind: "atm",
    money: "cash",
    template:
      "{bank|upper} {date|dd-MM-yyyy} {time|HH:mm} ATM {=WDL} RS{amount|plain} A/C XXXXXX{acct.4} CARD XX{card.4} SEQ {cheque} BAL RS{balance|plain}",
    gold: debit,
  },
  {
    ...common,
    id: "en-neft-out",
    root: "neft-out",
    kind: "transfer",
    money: "supplier",
    template:
      "Dear Customer, NEFT for Rs.{amount} favouring {employer|upper} has been processed and your A/c No. XXXXXXXX{acct.4} {=debited} on {date|dd-Mmm-yyyy}. UTR: {utr}. The receiving bank normally credits within 2 hrs. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-imps-out",
    root: "en-imps-out",
    kind: "transfer",
    money: "transfer",
    template:
      "IMPS {ref}: INR {amount} {=debited} from {bank.short} a/c -{acct.4} and sent to {person}, a/c -{other.4}, at {time|HH:mm} on {date|d/MM/yy}.",
    gold: debit,
  },
  {
    ...common,
    id: "en-imps-in",
    root: "en-imps-in",
    kind: "transfer",
    money: "transfer",
    template:
      "Rs{amount|short} {=recd} in a/c X{acct.2} thru IMPS. Sender {person|upper}. {date|dd.MM.yy} {time|HH:mm}. RRN {ref}. Thx, {bank.short}",
    gold: credit,
  },
  {
    ...common,
    id: "en-salary",
    root: "salary",
    kind: "salary",
    money: "salary",
    days: "month-end",
    template:
      "Salary {=credit} of Rs. {amount} from {employer} for {date|Mmm yyyy} posted to A/c XX{acct.4} on {date|dd/MM/yyyy}. Net available bal: Rs. {balance}. {bank}",
    gold: credit,
  },
  {
    ...common,
    id: "en-autopay-done",
    root: "autopay-done",
    kind: "autopay",
    money: "subscription",
    template:
      "UPI AutoPay: Rs {amount|short} {=debited} for {shop} on {date|d Mmm}. Mandate {code}. To pause or cancel it, open the mandates page of your UPI app. {bank.short}",
    gold: debit,
  },
  {
    ...common,
    id: "en-nach-emi",
    root: "en-nach-emi",
    kind: "autopay",
    money: "lender",
    template:
      "{date|dd/MM/yy} NACH-{=DR} {shop|upper} {amount} A/c {acct.4} Clg bal {balance} - {bank.short}",
    gold: debit,
  },
  {
    ...common,
    id: "en-refund-card",
    root: "refund",
    kind: "refund",
    money: "retail",
    template:
      "Refund from {shop}: Rs.{amount} {=credited} to {bank.short} Card {card.4} on {date|dd-MM-yy}. This will show in your next statement.",
    gold: credit,
  },
  {
    ...common,
    id: "en-reversal-done",
    root: "en-reversal-done",
    kind: "refund",
    money: "person",
    template:
      "Ref {ref}: your UPI payment of {date|dd Mmm} did not go through, so INR {amount} has been {=credited back} to A/c XX{acct.4}. Bal INR {balance}. Sorry for the trouble. {bank}",
    gold: credit,
  },
  {
    ...common,
    id: "en-interest",
    root: "en-interest",
    kind: "interest",
    money: "interest",
    days: "quarter-end",
    template:
      "SB int. for the qtr to {date|dd-MM-yyyy}: Rs {amount|plain} {=cr.} in a/c XXXX{acct.4}, less TDS if any. {bank.short}",
    gold: credit,
  },
  {
    ...common,
    id: "en-cheque",
    root: "en-cheque",
    kind: "cheque",
    money: "cheque",
    days: "working",
    template:
      "Chq {cheque} drawn on your a/c XXX{acct.4} for Rs.{amount|short}/- in favour of {employer} was {=paid} in clearing on {date|dd-MM-yy}. If you did not issue it, contact the branch today. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-cash-deposit",
    root: "cash-deposit",
    kind: "cash-deposit",
    money: "deposit",
    days: "working",
    template:
      "Cash Rs {amount|short} {=deposited} at our {place} branch, {date|dd/MM/yyyy}. Slip no {cheque}. Account ending {acct.4} stands at Rs {balance|short}. - {bank}",
    gold: credit,
  },
];

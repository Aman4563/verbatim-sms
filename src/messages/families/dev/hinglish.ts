import type { Family } from "../../build.ts";
import { credit, debit } from "../../slots.ts";
import { bankNames } from "../../values.ts";

const common = { split: "dev", lang: "hinglish", banks: bankNames("dev") } as const;

/** Payments, in Hindi written with Latin letters and mixed with English. */
export const HINGLISH: Family[] = [
  {
    ...common,
    id: "hg-upi-sent",
    root: "upi-sent",
    kind: "upi",
    money: "food",
    template:
      "Aapke {bank.short} a/c XX{acct.4} se Rs.{amount} {shop} ko {=bheje gaye}. UPI ref {ref}, {date|dd-MM-yy}. Aapne nahi kiya? Turant {help} par call karein.",
    gold: debit,
  },
  {
    ...common,
    id: "hg-upi-lines",
    root: "upi-lines",
    kind: "upi",
    money: "person",
    template:
      "Payment ho gaya!\n₹{amount|short} {person} ko {=diye}\n{date|d Mmm}, {time|h:mm a}\n{bank.short} a/c {acct.4}\nUPI ID {person.vpa}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-upi-received",
    root: "upi-received",
    kind: "upi",
    money: "person",
    template:
      "{person} ne aapko ₹{amount|short} {=bheje hain}. Paisa aapke {bank.short} khate (..{acct.4}) mein aa chuka hai. {date|dd Mmm yyyy} | UPI {ref}",
    gold: credit,
  },
  {
    ...common,
    id: "hg-credit-plain",
    root: "upi-credit",
    kind: "upi",
    money: "transfer",
    template:
      "Priya grahak, {date|dd/MM/yyyy} ko aapke khata sankhya XXXX{acct.4} mein {person.vpa} se UPI dwara Rs {amount} {=jama} hue. Kul shesh Rs {balance}. {bank}",
    gold: credit,
  },
  {
    ...common,
    id: "hg-credit-card",
    root: "credit-card",
    kind: "card",
    money: "retail",
    template:
      "{shop|upper} par Rs {amount} {=kharch} kiye gaye, {bank.short} Credit Card xx{card.4} se, {date|dd-Mmm-yy} {time|HH:mm}. Bachi hui limit Rs {available}. Aap nahi the? Card abhi block karein: {help}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-atm",
    root: "atm",
    kind: "atm",
    money: "cash",
    template:
      "ATM se Rs {amount|short} {=nikale gaye}, {place}, {date|dd/MM} {time|HH:mm}. A/c x{acct.4} mein ab Rs {balance} bache hain. Agar cash nahi mila to branch mein shikayat likhwayein. {bank}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-autopay-done",
    root: "autopay-done",
    kind: "autopay",
    money: "subscription",
    template:
      "{shop} ka AutoPay successful. {date|d Mmm} ko Rs {amount|short} {=kat gaye}, {bank.short} a/c {acct.4} se. Agli baar nahi chahiye to UPI app se mandate band kar dein.",
    gold: debit,
  },
  {
    ...common,
    id: "hg-refund",
    root: "refund",
    kind: "refund",
    money: "retail",
    template:
      "Aapka {shop} wala refund aa gaya hai: Rs.{amount|short} a/c no. ending {acct.4} mein {date|dd-MM-yyyy} ko {=credit} kar diye gaye. Dhanyavaad, {bank}",
    gold: credit,
  },
  {
    ...common,
    id: "hg-bill-paid",
    root: "autopay-done",
    kind: "bill-payment",
    money: "utility",
    template:
      "Bill bhar diya gaya! {shop}, consumer no {customer}, Rs {amount|short}. Paise {date|dd.MM.yyyy} ko {bank.short} a/c X{acct.3} se {=debit} hue. Receipt {code}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-neft-out",
    root: "neft-out",
    kind: "transfer",
    money: "transfer",
    template:
      "NEFT request safal. {person|upper} ke khate mein Rs {amount} {=bhej diye gaye} hain, pahunchne mein 2 ghante tak lag sakte hain. UTR {utr} dt {date|dd-MM-yy}. {bank.short}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-salary",
    root: "salary",
    kind: "salary",
    money: "salary",
    days: "month-end",
    template:
      "Salary aa gayi! {employer} se INR {amount} aapke {bank.short} salary account {acct.4} mein {=jama ho gaye}. {date|dd Mmm}, {time|HH:mm}",
    gold: credit,
  },
];

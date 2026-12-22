import type { Family } from "../../build.ts";
import { credit, debit } from "../../slots.ts";
import { bankNames } from "../../values.ts";

const common = { split: "dev", lang: "hi", banks: bankNames("dev") } as const;

/** Payments, in Hindi. */
export const HINDI: Family[] = [
  {
    ...common,
    id: "hi-upi-sent",
    root: "upi-sent",
    kind: "upi",
    money: "grocery",
    template:
      "आपके खाते XX{acct.4} से {date|dd-MM-yyyy} को रु.{amount} {=काटे गए}। यूपीआई से भुगतान: {shop}। संदर्भ संख्या {ref}। यदि यह लेनदेन आपने नहीं किया है तो तुरंत {help} पर फ़ोन करें। {bank.hi}",
    gold: debit,
  },
  {
    ...common,
    id: "hi-upi-received",
    root: "upi-received",
    kind: "upi",
    money: "person",
    template:
      "{person.hi} ने आपको यूपीआई से ₹{amount|short} {=भेजे हैं}। राशि आपके {bank.short} खाते {acct.4} में {date|d HM} को {time|HH:mm} बजे जमा हुई। Ref {ref}",
    gold: credit,
  },
  {
    ...common,
    id: "hi-atm",
    root: "atm",
    kind: "atm",
    money: "cash",
    template:
      "एटीएम से ₹{amount|short} की {=निकासी} हुई।\nस्थान: {place.hi}\nखाता: XXXX{acct.4}\nसमय: {date|dd/MM/yy} {time|HH:mm}\nशेष: ₹{balance}\n{bank.hi}",
    gold: debit,
  },
  {
    ...common,
    id: "hi-debit-card",
    root: "hi-debit-card",
    kind: "card",
    money: "counter",
    template:
      "{bank.hi}: {shop.hi} पर डेबिट कार्ड (अंतिम चार अंक {card.4}) से रु. {amount} की {=खरीदारी} की गई, दिनांक {date|dd.MM.yyyy}। कार्ड आपके पास नहीं है तो इसे तुरंत ब्लॉक कराएँ।",
    gold: debit,
  },
  {
    ...common,
    id: "hi-cash-deposit",
    root: "cash-deposit",
    kind: "cash-deposit",
    money: "deposit",
    days: "working",
    template:
      "प्रिय ग्राहक, {place.hi} शाखा में आपके बचत खाते {acct.4||deva} में {date|dd-MM-yyyy|deva} को ₹{amount|short|deva} नकद {=जमा} किए गए। उपलब्ध शेष ₹{balance||deva} है। धन्यवाद, {bank.hi}",
    gold: credit,
  },
  {
    ...common,
    id: "hi-bill-autopay",
    root: "bill-paid",
    kind: "autopay",
    money: "bill",
    template:
      "ऑटोपे सफल: {shop.hi} का ₹{amount|short} का बिल आपके {bank.short} खाते ({acct.4}) से {=चुका दिया गया} है। तारीख {date|d HM yyyy}। मैंडेट {code}",
    gold: debit,
  },
];

import type { Family } from "../../build.ts";
import { credit, debit, nothing } from "../../slots.ts";
import { bankNames } from "../../values.ts";

const common = { split: "dev", banks: bankNames("dev") } as const;

/**
 * Everyday phrases of bank alerts, such as "Avl Bal", "trf to" and "Not you?". Another writer added them
 * later, without having seen a tool. See docs/provenance.md.
 */
export const COMMON: Family[] = [
  {
    ...common,
    id: "en-upi-party-credited",
    root: "upi-sent",
    lang: "en",
    kind: "upi",
    money: "counter",
    ending: "T",
    template:
      "Dear Customer, UPI txn on {date|dd-Mmm-yy}: your A/c X{acct.4} is {=debited} for Rs.{amount} and {shop|upper} is credited. Ref No {ref}. Not you? Call {help}. -{bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-trf-vpa",
    root: "en-upi-trf-vpa",
    lang: "en",
    kind: "upi",
    money: "grocery",
    ending: "T",
    template:
      "Rs.{amount} {=debited} on {date|dd-Mmm-yy} {time|HH:mm} from A/c XX{acct.4}, trf to VPA {shop.vpa} ({shop|upper}). Avl Bal Rs.{balance}. UPI Ref No {ref}. Not you? Call {help} -{bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-upi-credit-vpa",
    root: "upi-credit",
    lang: "en",
    kind: "upi",
    money: "person",
    ending: "S",
    template:
      "Dear Customer, your A/c X{acct.4} was {=credited} on {date|dd-Mmm-yy} with INR {amount} from {person|upper} (VPA {person.vpa}). UPI Ref No {ref}. -{bank}",
    gold: credit,
  },
  {
    ...common,
    id: "en-card-spent-limit",
    root: "en-card-spent-limit",
    lang: "en",
    kind: "card",
    money: "retail",
    ending: "T",
    template:
      "INR {amount} {=spent} on {date|dd-Mmm-yy} at {shop|upper} using your {bank} Credit Card XX{card.4}. Avl Lmt: INR {available}. Not you? Call {help}",
    gold: debit,
  },
  {
    ...common,
    id: "en-card-bill-received",
    root: "en-card-bill-received",
    lang: "en",
    kind: "card-bill-payment",
    money: "cardBill",
    ending: "S",
    template:
      "Dear Customer, your payment of Rs.{amount} for {bank} Credit Card ending {card.4} was {=received} on {date|dd-Mmm-yy}. Avl Lmt is now Rs.{available}. Thank you.",
    gold: credit,
  },
  {
    ...common,
    id: "en-neft-credit-info",
    root: "en-neft-credit-info",
    lang: "en",
    kind: "transfer",
    money: "supplier",
    ending: "S",
    template:
      "Dear Customer, INR {amount} {=credited} in your A/c XX{acct.4} on {date|dd-Mmm-yy}. Info: NEFT-{utr}-{employer|upper}. Avl Bal INR {balance}. -{bank}",
    gold: credit,
  },
  {
    ...common,
    id: "en-charge-taken",
    root: "en-charge-taken",
    lang: "en",
    kind: "charge",
    money: "charge",
    days: "quarter-start",
    ending: "S",
    template:
      "Dear Customer, SMS alert charges of Rs.{amount} (incl. GST) for the last quarter have been {=debited} from A/c X{acct.4} on {date|dd-Mmm-yy}. Your Avl Bal is Rs.{balance}. -{bank}",
    gold: debit,
  },
  {
    ...common,
    id: "en-standing-instruction",
    root: "en-standing-instruction",
    lang: "en",
    kind: "standing-instruction",
    money: "standing",
    ending: "S",
    template:
      "Dear Customer, your Standing Instruction No {instruction} was executed on {date|dd-Mmm-yy}. Rs.{amount} {=debited} from A/c XX{acct.4} and trf to {person|upper}. Avl Bal Rs.{balance}. -{bank}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-upi-payment-debit",
    root: "hg-upi-payment-debit",
    lang: "hinglish",
    kind: "upi",
    money: "food",
    ending: "T",
    template:
      "Dear Customer, {shop|upper} ko UPI payment ke liye aapke A/c X{acct.4} se Rs.{amount} {=debit hue} hain. Date {date|dd-Mmm-yy}, Ref No {ref}. Avl Bal Rs.{balance}. -{bank}",
    gold: debit,
  },
  {
    ...common,
    id: "hg-upi-credit-mile",
    root: "hg-upi-credit-mile",
    lang: "hinglish",
    kind: "upi",
    money: "person",
    ending: "S",
    template:
      "Dear Customer, aapko UPI se Rs.{amount} {=mile hain}. Bhejne wale: {person} (VPA {person.vpa}), {date|dd-Mmm-yy} {time|HH:mm}. Paise aapke A/c XX{acct.4} mein {=credit ho gaye} hain. Avl Bal Rs.{balance}. -{bank}",
    gold: credit,
  },
  {
    ...common,
    id: "en-balance-only",
    root: "en-balance-only",
    lang: "en",
    kind: "balance",
    money: "transfer",
    ending: "S",
    template:
      "Dear Customer, your A/c X{acct.4}: Avl Bal INR {balance} as on {date|dd-Mmm-yy}, {time|HH:mm}. Cheques in clearing are not included. -{bank}",
    gold: nothing,
  },
  {
    ...common,
    id: "en-min-balance-notice",
    root: "en-min-balance-notice",
    lang: "en",
    kind: "low-balance",
    money: "minBalance",
    ending: "S",
    template:
      "Dear Customer, the balance in your A/c XX{acct.4} is below the required minimum of Rs.{minimum}. Please add funds by {due|dd-Mmm-yy}, else Rs.{charge} (incl. GST) will be debited as min balance charges. Avl Bal Rs.{low}. -{bank}",
    gold: nothing,
  },
];

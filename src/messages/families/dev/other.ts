import type { Family } from "../../build.ts";
import { nothing } from "../../slots.ts";
import { bankNames, UNNAMED_BANK } from "../../values.ts";

const common = { split: "dev", banks: bankNames("dev"), gold: nothing } as const;
/** Messages about fraud name no real bank or shop, not even as the sender. */
const fraud = { split: "dev" as const, banks: [UNNAMED_BANK], gold: nothing };

/** Messages that report no payment, although nearly all of them quote an amount. */
export const OTHER: Family[] = [
  {
    ...common,
    id: "en-otp-card",
    root: "otp-shop",
    lang: "en",
    kind: "otp",
    money: "retail",
    template:
      "{otp} is the OTP for your purchase of Rs {amount} at {shop}, card xx{card.4}. It works for 5 min. Nobody from {bank} will ever ask you for it.",
  },
  {
    ...common,
    id: "en-otp-transfer",
    root: "en-otp-transfer",
    lang: "en",
    kind: "otp",
    money: "transfer",
    template:
      "OTP {otp}\nTo add payee {person} and send INR {amount} from A/c ..{acct.4}.\nGenerated {date|dd/MM/yy} {time|HH:mm}. Keep it to yourself.\n{bank.short} NetBanking",
  },
  {
    ...common,
    id: "en-declined-card",
    root: "declined",
    lang: "en",
    kind: "declined",
    money: "counter",
    template:
      "{shop|upper} INR {amount|plain} DECLINED on {bank.short} card {card.4}, {date|dd-MM-yy} {time|HH:mm}. Reason: insufficient funds. Your account was not charged.",
  },
  {
    ...common,
    id: "en-reversal-pending",
    root: "reversal-pending",
    lang: "en",
    kind: "reversal-pending",
    money: "food",
    template:
      "We couldn't complete your UPI payment of Rs.{amount|short} to {shop}. In case A/c XX{acct.4} shows a debit, it will be reversed by {later|dd Mmm}. No need to raise a complaint before that. Ref {ref} {bank}",
  },
  {
    ...common,
    id: "en-upcoming-autopay",
    root: "en-upcoming-autopay",
    lang: "en",
    kind: "upcoming",
    money: "subscription",
    template:
      "UPI AutoPay due {later|dd/MM/yyyy}: {shop}. Rs {amount} will be auto-debited, {bank.short} A/c {acct.4} (UMN {code}). To stop it, act at least a day earlier in the app where you set it up.",
  },
  {
    ...common,
    id: "en-collect",
    root: "collect",
    lang: "en",
    kind: "collect-request",
    money: "retail",
    template:
      "Collect request: {shop.vpa} wants INR {amount} from you. Approve with your UPI PIN only if you expected this. Lapses {later|d Mmm}, {time|h:mm A}. {bank}",
  },
  {
    ...common,
    id: "en-limit-offer",
    root: "en-limit-offer",
    lang: "en",
    kind: "limit",
    money: "retail",
    template:
      "Credit limit on your {bank} Card ending {card.4} can go up from Rs {oldLimit|short} to Rs {limit|short}. It stays as it is unless you agree. To accept, send YES to {phone} by {later|dd Mmm yyyy}.",
  },
  {
    ...common,
    id: "en-card-bill",
    root: "en-card-bill",
    lang: "en",
    kind: "bill-due",
    money: "cardBill",
    template:
      "{bank.short} CC {card.4} stmt dt {date|dd/MM/yy}. Total due: {amount}. Min due: {part}. Pay by: {due|dd/MM/yy}. Kindly ignore if already paid.",
  },
  {
    ...common,
    id: "en-offer",
    root: "en-offer",
    lang: "en",
    kind: "offer",
    money: "offer",
    template:
      "Shopping at {shop} this week? Spend Rs {amount|short} or more on your {bank} Debit Card before {later|d Mmm} and get 10% cashback, credited in 60 days. T&C apply.",
  },
  {
    ...fraud,
    id: "en-fraud-warning",
    root: "en-fraud-warning",
    lang: "en",
    kind: "fraud-warning",
    money: "transfer",
    template:
      "Got a call that Rs {amount|short} was credited to you by mistake and must be sent back? It is likely a fraud. Look at your balance in your own app, not at the SMS they sent. Report: {help}. In public interest, from your bank",
  },
  {
    ...fraud,
    id: "en-fake-credit",
    root: "en-fake-credit",
    lang: "en",
    kind: "fake-credit",
    money: "person",
    fromPhone: true,
    template:
      "Your a/c is credited by Rs.{amount|plain} from {person|upper} on {date|dd-MM-yy}. Sir this is sent wrongly to your number pls return it on {person.vpa} urgent, mother is in hospital",
  },
  {
    ...common,
    id: "hg-otp",
    root: "otp-shop",
    lang: "hinglish",
    kind: "otp",
    money: "travel",
    template:
      "{shop} ko Rs {amount|short} dene ke liye aapka OTP hai {otp}. 10 minute tak valid. Yeh kisi ko na batayein, bank wale bhi nahi maangte. - {bank}",
  },
  {
    ...common,
    id: "hg-declined-upi",
    root: "declined",
    lang: "hinglish",
    kind: "declined",
    money: "grocery",
    template:
      "Payment fail! {shop} ko ₹{amount|short} nahi gaye kyunki UPI PIN galat tha. {bank.short} a/c {acct.4} se koi paisa nahi kata. {time|HH:mm}, {date|dd Mmm}",
  },
  {
    ...common,
    id: "hg-upcoming-emi",
    root: "hg-upcoming-emi",
    lang: "hinglish",
    kind: "upcoming",
    money: "lender",
    template:
      "Yaad rahe: {shop} ki EMI Rs {amount} {later|dd-MM-yyyy} ko a/c XX{acct.4} se kategi. Khate mein paisa rakhein, warna bounce charge lagega. {bank}",
  },
  {
    ...common,
    id: "hg-collect",
    root: "collect",
    lang: "hinglish",
    kind: "collect-request",
    money: "bill",
    template:
      "{shop} ({shop.vpa}) ne UPI par aapse Rs.{amount|short} maange hain. Dena hai to {bank.short} app mein PIN daalein, nahi to Decline karein. {date|dd/MM} {time|h:mm a}",
  },
  {
    ...common,
    id: "hg-utility-bill",
    root: "hg-utility-bill",
    lang: "hinglish",
    kind: "bill-due",
    money: "bill",
    template:
      "{shop} ka naya bill aa gaya: Rs {amount|short}, last date {due|d Mmm}. Late fee se bachne ke liye {bank} app se time par bhar dein. Consumer no {customer}",
  },
  {
    ...fraud,
    id: "hg-fake-cashback",
    root: "hg-fake-cashback",
    lang: "hinglish",
    kind: "fake-credit",
    money: "person",
    fromPhone: true,
    template:
      "Mubarak ho! Aapke khate mein Rs {amount|short} ka cashback credit hua hai. Paisa lene ke liye link kholkar apna UPI PIN daalein: {link} Offer sirf aaj tak",
  },
  {
    ...common,
    id: "hi-reversal-pending",
    root: "reversal-pending",
    lang: "hi",
    kind: "reversal-pending",
    money: "retail",
    template:
      "{shop.hi} को ₹{amount|short} का यूपीआई भुगतान पूरा नहीं हो सका। अगर खाते XX{acct.4} से पैसे कट गए हैं तो {later|d HM} तक अपने आप वापस आ जाएँगे। संदर्भ {ref} - {bank.hi}",
  },
  {
    ...common,
    id: "hi-atm-limit",
    root: "hi-atm-limit",
    lang: "hi",
    kind: "limit",
    money: "atmLimit",
    template:
      "सूचना: आपके {bank.hi} डेबिट कार्ड {card.4} से एटीएम पर एक दिन में अब अधिकतम रु.{amount|short} निकाले जा सकते हैं। यह सीमा {date|dd/MM/yyyy} से लागू है और इसे ऐप में बदला जा सकता है।",
  },
  {
    ...fraud,
    id: "hi-fraud-warning",
    root: "hi-fraud-warning",
    lang: "hi",
    kind: "fraud-warning",
    money: "deposit",
    template:
      'सावधान रहें! "आपके खाते में ₹{amount|short} आए हैं, लेने के लिए पिन डालें" जैसे संदेश ठगी के लिए भेजे जाते हैं। पैसे पाने के लिए यूपीआई पिन कभी नहीं डालना होता। ऐसा संदेश मिले तो {help} पर बताएँ। जनहित में जारी',
  },
];

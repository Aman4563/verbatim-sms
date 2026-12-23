/**
 * Everything that a message can name. Banks and well-known shops are real, because tools look for
 * them. People, employers, suppliers and small shops are invented. No value comes from a real message.
 */
import type { Direction } from "../core/types.ts";
import { randomFrom } from "./random.ts";

export interface Named {
  name: string;
  /** How it is written in Hindi. */
  hi?: string;
  /**
   * Other Latin forms of a brand that count if a message writes it in Hindi letters. See "Accepted Latin
   * names" in docs/LABEL_GUIDE.md. Forms that differ only in capitals or "and" aren't listed: scoring ignores both.
   */
  also?: readonly string[];
}

export interface Bank {
  name: string;
  short: string;
  hi: string;
  /** The sender without the two letters for the phone network and the ending. Not checked per bank. */
  sender: string;
  /** Which of our test sets may use it. */
  set: "both" | "dev" | "sealed";
}

const bank = (set: Bank["set"], name: string, short: string, hi: string, sender: string): Bank => ({
  name,
  short,
  hi,
  sender,
  set,
});

export const BANKS: readonly Bank[] = [
  bank("sealed", "AU Small Finance Bank", "AU Bank", "एयू स्मॉल फाइनेंस बैंक", "AUBANK"),
  bank("both", "Axis Bank", "Axis Bank", "एक्सिस बैंक", "AXISBK"),
  bank("dev", "Bandhan Bank", "Bandhan Bank", "बंधन बैंक", "BANDHN"),
  bank("dev", "Bank of Baroda", "BOB", "बैंक ऑफ बड़ौदा", "BOBSMS"),
  bank("both", "Bank of India", "BOI", "बैंक ऑफ इंडिया", "BOIIND"),
  bank("both", "Bank of Maharashtra", "Mahabank", "बैंक ऑफ महाराष्ट्र", "MAHABK"),
  bank("both", "Canara Bank", "Canara Bank", "केनरा बैंक", "CANBNK"),
  bank("sealed", "Central Bank of India", "CBoI", "सेंट्रल बैंक ऑफ इंडिया", "CENTBK"),
  bank("sealed", "City Union Bank", "CUB", "सिटी यूनियन बैंक", "CUBANK"),
  bank("both", "DCB Bank", "DCB Bank", "डीसीबी बैंक", "DCBBNK"),
  bank("both", "Federal Bank", "Federal Bank", "फेडरल बैंक", "FEDBNK"),
  bank("both", "HDFC Bank", "HDFC Bank", "एचडीएफसी बैंक", "HDFCBK"),
  bank("both", "ICICI Bank", "ICICI Bank", "आईसीआईसीआई बैंक", "ICICIB"),
  bank("sealed", "IDBI Bank", "IDBI Bank", "आईडीबीआई बैंक", "IDBIBK"),
  bank("both", "IDFC FIRST Bank", "IDFC FIRST", "आईडीएफसी फर्स्ट बैंक", "IDFCFB"),
  bank("both", "Indian Bank", "Indian Bank", "इंडियन बैंक", "INDBNK"),
  bank("dev", "Indian Overseas Bank", "IOB", "इंडियन ओवरसीज बैंक", "IOBCHN"),
  bank("both", "IndusInd Bank", "IndusInd Bank", "इंडसइंड बैंक", "INDUSB"),
  bank("both", "J&K Bank", "J&K Bank", "जेएंडके बैंक", "JKBANK"),
  bank("both", "Karnataka Bank", "KBL", "कर्नाटक बैंक", "KBLBNK"),
  bank("sealed", "Karur Vysya Bank", "KVB", "करूर वैश्य बैंक", "KVBANK"),
  bank("sealed", "Kotak Mahindra Bank", "Kotak Bank", "कोटक महिंद्रा बैंक", "KOTAKB"),
  bank("dev", "Punjab & Sind Bank", "PSB", "पंजाब एंड सिंध बैंक", "PSBANK"),
  bank("both", "Punjab National Bank", "PNB", "पंजाब नेशनल बैंक", "PNBSMS"),
  bank("sealed", "RBL Bank", "RBL Bank", "आरबीएल बैंक", "RBLBNK"),
  bank("both", "South Indian Bank", "SIB", "साउथ इंडियन बैंक", "SIBSMS"),
  bank("both", "State Bank of India", "SBI", "भारतीय स्टेट बैंक", "SBIINB"),
  bank("both", "UCO Bank", "UCO Bank", "यूको बैंक", "UCOBNK"),
  bank("both", "Union Bank of India", "Union Bank", "यूनियन बैंक ऑफ इंडिया", "UNIONB"),
  bank("sealed", "Yes Bank", "Yes Bank", "यस बैंक", "YESBNK"),
];

/** The Reserve Bank's list of banks too important to fail. They stay in both sets. */
const SYSTEMIC = ["State Bank of India", "HDFC Bank", "ICICI Bank"];

/**
 * Which banks each set keeps to itself. A draw decides, so nobody chose them for how well a tool reads
 * them.
 */
export function drawReserved(): { sealed: string[]; dev: string[] } {
  const others = BANKS.map(({ name }) => name).filter((name) => !SYSTEMIC.includes(name));
  const drawn = randomFrom("reserved banks 2026-12-23").shuffle(others);
  return { sealed: drawn.slice(0, 8).sort(), dev: drawn.slice(8, 12).sort() };
}

/** The bank of a message about fraud, which never names a real one. */
export const UNNAMED_BANK = "Unnamed bank";
export const UNNAMED_SENDER = "EXMPBK";

export const bankNames = (set: "dev" | "sealed"): string[] =>
  BANKS.filter((item) => item.set === "both" || item.set === set).map(({ name }) => name);

/** Amounts in paise: `min` to `max` in steps of `step`, or one of a few. */
export type Money = { min: number; max: number; step: number } | { among: readonly number[] };
const rupees = (min: number, max: number, step = 1): Money => ({
  min: min * 100,
  max: max * 100,
  step: step * 100,
});

const named = (...items: [name: string, hi?: string, ...also: string[]][]): Named[] =>
  items.map(([name, hi, ...also]) => ({
    name,
    ...(hi === undefined ? {} : { hi }),
    ...(also.length === 0 ? {} : { also }),
  }));

/** Who is paid, with amounts that fit. */
export const SHOPS = {
  food: {
    money: rupees(89, 1450),
    shops: named(
      ["Swiggy", "स्विगी"],
      ["Zomato", "जोमैटो"],
      ["Domino's Pizza", "डोमिनोज पिज्जा", "Domino's"],
      ["Cafe Coffee Day", "कैफे कॉफी डे", "Café Coffee Day"],
      ["Haldiram's", "हल्दीराम"],
      ["Annapurna Tiffin Centre", "अन्नपूर्णा टिफिन सेंटर"],
      ["Green Chilli Restaurant", "ग्रीन चिली रेस्टोरेंट"],
      ["Laxmi Sweets and Farsan", "लक्ष्मी स्वीट्स एंड फरसाण"],
    ),
  },
  grocery: {
    money: rupees(64, 3900, 0.5),
    shops: named(
      ["Blinkit", "ब्लिंकिट"],
      ["Zepto", "जेप्टो"],
      ["BigBasket", "बिगबास्केट"],
      ["DMart", "डीमार्ट"],
      ["Reliance Fresh", "रिलायंस फ्रेश"],
      ["Shree Ganesh Kirana", "श्री गणेश किराना"],
      ["Janta Provision Store", "जनता प्रोविजन स्टोर"],
      ["Sai Krupa Vegetables", "साई कृपा वेजिटेबल्स"],
    ),
  },
  retail: {
    money: rupees(349, 18990),
    shops: named(
      ["Amazon", "अमेजन"],
      ["Flipkart", "फ्लिपकार्ट"],
      ["Myntra", "मिंत्रा"],
      ["Croma", "क्रोमा"],
      ["Decathlon", "डेकाथलॉन"],
      ["Lenskart", "लेंसकार्ट"],
      ["Nykaa", "नायका"],
      ["New Bharat Electricals", "न्यू भारत इलेक्ट्रिकल्स"],
      ["Roopkala Sarees", "रूपकला साड़ीज"],
    ),
  },
  travel: {
    money: rupees(120, 9400, 0.05),
    shops: named(
      ["IRCTC", "आईआरसीटीसी"],
      ["Uber", "उबर"],
      ["Ola Cabs", "ओला कैब्स", "Ola"],
      ["MakeMyTrip", "मेकमायट्रिप"],
      ["redBus", "रेडबस"],
      ["IndiGo", "इंडिगो"],
    ),
  },
  counter: {
    money: rupees(110, 6200, 0.01),
    shops: named(
      ["Indian Oil", "इंडियन ऑयल", "IndianOil"],
      ["Apollo Pharmacy", "अपोलो फार्मेसी"],
      ["Highway Star Fuels", "हाईवे स्टार फ्यूल्स"],
      ["Trends", "ट्रेंड्स"],
      ["Anand Medical and General", "आनंद मेडिकल एंड जनरल"],
      ["PVR Inox", "पीवीआर आइनॉक्स"],
      ["More Supermarket", "मोर सुपरमार्केट", "More"],
    ),
  },
  bill: {
    money: rupees(239, 3400),
    shops: named(
      ["Tata Power", "टाटा पावर"],
      ["BESCOM", "बेसकॉम"],
      ["MSEDCL", "एमएसईडीसीएल"],
      ["Airtel Postpaid", "एयरटेल पोस्टपेड", "Airtel"],
      ["Indane Gas", "इंडेन गैस", "Indane"],
      ["ACT Fibernet", "एसीटी फाइबरनेट", "ACT"],
      ["Jio Fiber", "जियो फाइबर", "JioFiber"],
    ),
  },
  // Electricity and gas suppliers, which use a consumer number.
  utility: {
    money: rupees(239, 3400),
    shops: named(
      ["Tata Power", "टाटा पावर"],
      ["BESCOM", "बेसकॉम"],
      ["MSEDCL", "एमएसईडीसीएल"],
      ["Torrent Power", "टोरेंट पावर"],
      ["Mahanagar Gas", "महानगर गैस"],
    ),
  },
  subscription: {
    money: rupees(149, 649, 50),
    shops: named(
      ["Netflix", "नेटफ्लिक्स"],
      ["Spotify", "स्पॉटिफाई"],
      ["JioHotstar", "जियोहॉटस्टार"],
      ["YouTube Premium", "यूट्यूब प्रीमियम", "YouTube"],
      ["Sony LIV", "सोनी लिव"],
      ["Audible", "ऑडिबल"],
    ),
  },
  lender: {
    money: rupees(1850, 24600),
    shops: named(
      ["Bajaj Finance", "बजाज फाइनेंस"],
      ["Tata Capital", "टाटा कैपिटल"],
      ["Muthoot Finance", "मुथूट फाइनेंस"],
      ["L&T Finance", "एलएंडटी फाइनेंस"],
      ["Shriram Finance", "श्रीराम फाइनेंस"],
    ),
  },
} as const satisfies Record<string, { money: Money; shops: Named[] }>;
export type ShopGroup = keyof typeof SHOPS;

/** Amounts of payments to or from people and firms, and at machines. */
export const MONEY = {
  person: rupees(50, 9500, 10),
  transfer: rupees(2000, 78000, 50),
  supplier: rupees(4200, 185000, 0.5),
  salary: rupees(18500, 142000, 1),
  cash: rupees(500, 10000, 500),
  deposit: rupees(2000, 49000, 500),
  cheque: rupees(4200, 185000),
  offer: rupees(1000, 8000, 500),
  atmLimit: rupees(10000, 50000, 5000),
  interest: rupees(38, 2900, 0.01),
  cardBill: rupees(1200, 64000, 0.01),
  standing: rupees(500, 50000, 500),
  // 10, 12, 15, 20 and 25 rupees with 18% tax.
  charge: { among: [1180, 1416, 1770, 2360, 2950] },
  minBalance: { among: [100_000, 200_000, 500_000, 1_000_000] },
} as const satisfies Record<string, Money>;
export type MoneyKind = keyof typeof MONEY;

/** What a bank takes, tax included, if an account stays below its minimum. */
export const LOW_BALANCE_CHARGE: Record<number, number> = {
  100000: 11_800,
  200000: 17_700,
  500000: 29_500,
  1000000: 59_000,
};

/** Invented people: first names and surnames paired by hand. */
export const PEOPLE: readonly Named[] = named(
  ["Tarun Beniwal", "तरुण बेनीवाल"],
  ["Shalini Barve", "शालिनी बर्वे"],
  ["Imtiyaz Qazi", "इम्तियाज काजी"],
  ["Devika Unnithan", "देविका उन्नीतन"],
  ["Harjot Sandhu", "हरजोत संधू"],
  ["Pallavi Tamhane", "पल्लवी ताम्हणे"],
  ["Mukesh Dabgar", "मुकेश डबगर"],
  ["Farida Contractor", "फरीदा कॉन्ट्रैक्टर"],
  ["Subhash Mondal", "सुभाष मंडल"],
  ["Rekha Dhanuka", "रेखा धानुका"],
  ["Gautam Hegde", "गौतम हेगड़े"],
  ["Nirmala Toppo", "निर्मला टोप्पो"],
  ["Ashwin Pillai", "अश्विन पिल्लई"],
  ["Kavita Bhadauria", "कविता भदौरिया"],
  ["Joseph Lobo", "जोसेफ लोबो"],
  ["Meenakshi Vaidhya", "मीनाक्षी वैद्य"],
  ["Yogesh Tandel", "योगेश तांडेल"],
  ["Parveen Siddiqa", "परवीन सिद्दीका"],
  ["Dinesh Chhabra", "दिनेश छाबड़ा"],
  ["Lalita Meher", "ललिता मेहर"],
);

/** Invented firms that pay salaries or are paid by cheque and transfer. */
export const EMPLOYERS: readonly Named[] = named(
  ["Nilgiri Softworks Pvt Ltd"],
  ["Sahyadri Auto Components"],
  ["Ujjwal Packaging LLP"],
  ["Kaveri Loom Textiles"],
  ["Bluepeak Logistics"],
  ["Navdeep Engineering Works"],
  ["Triveni Agro Foods"],
);

export const PLACES: readonly Named[] = named(
  ["Kothrud", "कोथरूड"],
  ["Gomti Nagar", "गोमती नगर"],
  ["Jayanagar", "जयनगर"],
  ["Salt Lake", "साल्ट लेक"],
  ["Vaishali Nagar", "वैशाली नगर"],
  ["Karol Bagh", "करोल बाग"],
  ["Adyar", "अड्यार"],
  ["Boring Road", "बोरिंग रोड"],
);

/**
 * Common real endings of payment IDs. The name in front is invented: letters, "test" and four digits. No ID
 * is meant to belong to anyone. The privacy scan allows exactly this form.
 */
export const ID_ENDINGS = [
  "ybl",
  "okaxis",
  "okhdfcbank",
  "oksbi",
  "okicici",
  "paytm",
  "ibl",
  "axl",
  "upi",
  "apl",
] as const;
/** For an ID that a message tells the reader to send money to, so that nobody can pay a stranger that way. */
export const INVENTED_ENDINGS = ["examplebank", "exampleupi", "examplepay"] as const;
/**
 * The kinds of message that tell the reader to send money to the ID they show. A request to pay doesn't: it
 * is approved inside an app.
 */
export const SAYS_SEND_TO: readonly string[] = ["fake-credit"];
export const HELPLINE = "1800 000 0000";
/** A name must not hint at a payment, a refund or an advertisement. */
export const LINKS = ["account-check", "service-desk", "kyc-update"] as const;
/**
 * The regulator keeps transactional for what the customer started within the last half hour. These kinds
 * are that whatever the direction, and the next ones only if money left the account.
 */
const STARTED = "otp,card,atm,cash-deposit,bill-payment,declined,reversal-pending".split(",");
const STARTED_IF_SENT = ["upi", "transfer"];
/**
 * Everything that comes from someone else, from a schedule or from the bank. A refund too: the customer
 * paid earlier, and the shop or the bank sends the money back later.
 */
const SERVICE =
  "salary,autopay,standing-instruction,refund,interest,cheque,charge,card-bill-payment,upcoming,collect-request,limit,bill-due,fraud-warning,fake-credit,balance,low-balance".split(
    ",",
  );

/** The letter that ends a sender: transactional, service or promotional. Sources: docs/provenance.md. */
export function endingFor(kind: string, direction: Direction): "T" | "S" | "P" {
  if (kind === "offer") return "P";
  if (STARTED.includes(kind)) return "T";
  if (STARTED_IF_SENT.includes(kind)) return direction === "debit" ? "T" : "S";
  if (SERVICE.includes(kind)) return "S";
  throw new Error(`no sender ending is set for the kind "${kind}"`);
}
/** Phone network and region: the two letters before a sender. */
export const NETWORKS = ["VM", "AX", "JD", "VK", "AD", "BP", "TM", "JM", "VA", "CP"] as const;

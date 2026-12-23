import { describe, expect, test } from "vitest";
import { scanPrivacy } from "../scripts/privacy-scan.ts";
import { plainDigits } from "../src/core/digits.ts";
import { DEV_SEED, fill } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { randomFrom } from "../src/messages/random.ts";
import { makeScene, type Slot } from "../src/messages/slots.ts";
import {
  BANKS,
  bankNames,
  drawReserved,
  EMPLOYERS,
  endingFor,
  ID_ENDINGS,
  LINKS,
  PEOPLE,
  PLACES,
  SHOPS,
  UNNAMED_BANK,
} from "../src/messages/values.ts";

const rows = DEV_FAMILIES.flatMap((family) =>
  [0, 1, 2, 3, 4].map((i) => ({ family, ...fill(family, DEV_SEED, i) })),
);
const shops = Object.values(SHOPS).flatMap((group) => group.shops);
const forms = (items: readonly { name: string; hi?: string }[]) =>
  new Set(items.flatMap(({ name, hi }) => [name, ...(hi ? [hi] : [])]).map((s) => s.toLowerCase()));

const LISTS: Record<string, Set<string>> = {
  bank: new Set(BANKS.flatMap((b) => [b.name, b.short, b.hi]).map((s) => s.toLowerCase())),
  shop: forms(shops),
  person: forms(PEOPLE),
  employer: forms(EMPLOYERS),
  place: forms(PLACES),
};
const MONEY = /^\d[\d,]*(?:\.\d{1,2})?$/;
const DATE = /^[\d\p{L}\p{M}]+(?:[-/ ,.]*[\d\p{L}\p{M}]+)*$/u;
const RULES: Record<string, RegExp> = {
  amount: MONEY,
  balance: MONEY,
  limit: MONEY,
  oldLimit: MONEY,
  available: MONEY,
  part: MONEY,
  minimum: MONEY,
  low: MONEY,
  charge: MONEY,
  acct: /^\d{2,4}$/,
  card: /^\d{4}$/,
  other: /^\d{4}$/,
  date: DATE,
  later: DATE,
  due: DATE,
  past: DATE,
  time: /^\d{1,2}:\d\d(?::\d\d)?(?: ?[APap][Mm])?$/,
  ref: /^6\d{11}$/,
  utr: /^N\d{3}26\d{9}$/,
  code: /^[BCDFGHJKLMNPQRSTVWXZ]{3}\d{7}$/,
  otp: /^\d{6}$/,
  cheque: /^\d{6}$/,
  customer: /^\d{9}$/,
  instruction: /^\d{8}$/,
  phone: /^5\d{9}$/,
  help: /^1800 000 0000$/,
  link: /^https:\/\/[a-z-]+\.example\/[a-z0-9]+$/,
};

const OUR_ID = /^[a-z]+test\d{4}@(?:ybl|okaxis|okhdfcbank|oksbi|okicici|paytm|ibl|axl|upi|apl)$/;
const SEND_TO_ID = /^[a-z]+test\d{4}@example(?:bank|upi|pay)$/;

function isInvented({ name, text }: Slot): boolean {
  if (name.endsWith(".vpa")) return OUR_ID.test(text) || SEND_TO_ID.test(text);
  const [base = ""] = name.split(".");
  return LISTS[base]?.has(text.toLowerCase()) ?? RULES[base]?.test(plainDigits(text)) ?? false;
}

describe("values are invented", () => {
  test("every slot value belongs to its list or rule", () => {
    for (const { family, slots } of rows) {
      for (const slot of slots.filter(({ name }) => name !== "said")) {
        expect(isInvented(slot), `${family.id}: ${slot.name} "${slot.text}"`).toBe(true);
      }
    }
  });

  test("the check above refuses values from elsewhere", () => {
    const slot = (name: string, text: string) => ({ name, text, value: text, start: 0, end: 1 });
    expect(isInvented(slot("person", "Someone Else"))).toBe(false);
    expect(isInvented(slot("phone", `9${"0".repeat(9)}`))).toBe(false);
    expect(isInvented(slot("shop.vpa", `swiggy${"@"}elsewhere`))).toBe(false);
    expect(isInvented(slot("shop.vpa", `swiggy${"@"}ybl`))).toBe(false);
    expect(isInvented(slot("unknown", "1"))).toBe(false);
  });

  test("a payment ID has the letters of its payee, then test, four digits and a listed ending", () => {
    const list = "ybl okaxis okhdfcbank oksbi okicici paytm ibl axl upi apl";
    expect(ID_ENDINGS.join(" ")).toBe(list);
    const lettersOf = (name = "") => name.toLowerCase().replace(/[^a-z]/g, "");
    const endings = new Set<string>();
    for (const money of Object.keys(SHOPS) as (keyof typeof SHOPS)[]) {
      for (let i = 0; i < 40; i += 1) {
        const [own, order] = [randomFrom(`${money} ${i}`), randomFrom(money)];
        const { values } = makeScene(own, order, i, { bank: null, money, days: "any" });
        const [shop = "", person = ""] = [values["shop.vpa"], values["person.vpa"]];
        for (const id of [shop, person]) {
          expect(id).toMatch(OUR_ID);
          endings.add(id.split("@")[1] ?? "");
        }
        expect(shop.split("test")[0]).toBe(lettersOf(values.shop));
        // A person may use the surname alone, or with the first name or its first letter.
        const [first = "", last = ""] = (values.person ?? "").toLowerCase().split(" ");
        expect([last, first + last, first.slice(0, 1) + last]).toContain(person.split("test")[0]);
      }
    }
    expect([...endings].sort()).toEqual([...ID_ENDINGS].sort());
  });

  test("an ID has an invented ending if the message tells the reader to send money to it", () => {
    // These families were picked by reading. Nobody should be able to pay a stranger because of our text.
    const telling = ["en-fake-credit"];
    // A request to pay is approved inside an app, and tells nobody to send money to an address.
    const requests = ["en-collect", "hg-collect"];
    const found = new Set<string>();
    for (const { family, message, slots } of rows) {
      for (const { text } of slots.filter(({ name }) => name.endsWith(".vpa"))) {
        const tells = telling.includes(family.id);
        expect(text, message.id).toMatch(tells ? SEND_TO_ID : OUR_ID);
        // An ID in any other message without a payment has to be read, and added above if it fits.
        const isRead = tells || requests.includes(family.id);
        expect(message.gold.direction === "none", message.id).toBe(isRead);
        if (isRead) found.add(family.id);
      }
    }
    expect([...found].sort()).toEqual([...telling, ...requests].sort());
  });

  test("the name of a link hints at no payment, refund or advertisement", () => {
    expect(LINKS).toEqual(["account-check", "service-desk", "kyc-update"]);
    for (const name of LINKS) {
      expect(name).not.toMatch(
        /pay|refund|cash|credit|debit|money|claim|reward|gift|offer|win|prize|deal/,
      );
    }
  });

  test("no digit, link or payment ID is typed into the wording by hand", () => {
    // A PIN, "24x7" and spans of days or minutes are wording. Anything longer must come from a rule.
    for (const { id, template } of DEV_FAMILIES) {
      expect(template.replace(/\{[^}]*\}/g, ""), id).not.toMatch(/\p{Nd}{3}|@\w|:\/\//u);
    }
  });

  test("every message passes the privacy scan", () => {
    for (const { message } of rows) {
      expect(scanPrivacy(`${message.sender}\n${message.text}`), message.id).toEqual([]);
    }
  });

  test("the text is in one Unicode form, with no stray spaces", () => {
    for (const { message } of rows) {
      expect(message.text).toBe(message.text.normalize("NFC"));
      expect(message.text, message.id).not.toMatch(/ {2}|^\s|\s$| \n|[{}]/);
    }
  });
});

describe("Hindi", () => {
  const texts = [
    ...DEV_FAMILIES.map(({ template }) => template),
    ...rows.map(({ message }) => message.text),
    ...[...BANKS, ...shops, ...PEOPLE, ...EMPLOYERS, ...PLACES].map((item) => item.hi ?? ""),
  ].map((text) => text.normalize("NFC"));

  test("only ड़ and ढ़ carry a dot, so that one word is never written two ways", () => {
    for (const text of texts) expect(text).not.toMatch(/(?<![डढ])\u093c/u);
  });

  test('"खाता" becomes "खाते" before a word such as से or में', () => {
    for (const text of texts) {
      expect(text).not.toMatch(
        /खाता(?:\s+(?:संख्या\s+)?[(X*.]*(?:\{[^}]*\}|\p{Nd}+)\)?)?\s+(?:से|में|को|पर|का|की|के)(?!\p{L})/u,
      );
    }
    expect("खाता XX{acct.4} से").toMatch(/खाता/);
  });

  test("banks are written in Hindi letters in every Hindi message", () => {
    const latin = BANKS.flatMap((bank) => [bank.name, bank.short]);
    for (const { message } of rows.filter(({ message }) => message.lang === "hi")) {
      expect(latin.filter((name) => message.text.includes(name))).toEqual([]);
    }
  });
});

test("a bill asks for a consumer number only from a supplier that uses one", () => {
  for (const { message } of rows.filter(({ message }) => /consumer no/i.test(message.text))) {
    expect(message.text, message.id).not.toMatch(/Airtel|Jio|ACT/);
  }
});

describe("senders", () => {
  /** Set apart from the code, from the regulator's rule. "T": the customer has just started it. "P": an offer. */
  const ENDINGS = {
    T: `en-upi-terse en-upi-lines en-upi-string en-upi-qr en-credit-card en-debit-card-pos en-card-lines
      en-card-online en-atm en-atm-terse en-neft-out en-imps-out en-cash-deposit
      hg-upi-sent hg-upi-lines hg-credit-card hg-atm hg-bill-paid hg-neft-out
      hi-upi-sent hi-atm hi-debit-card hi-cash-deposit
      en-otp-card en-otp-transfer hg-otp en-declined-card hg-declined-upi
      en-reversal-pending hi-reversal-pending
      en-upi-party-credited en-upi-trf-vpa en-card-spent-limit hg-upi-payment-debit`,
    S: `en-upi-received en-upi-received-terse en-imps-in en-salary en-autopay-done en-nach-emi
      en-refund-card en-reversal-done en-interest en-cheque
      hg-upi-received hg-credit-plain hg-autopay-done hg-refund hg-salary
      hi-upi-received hi-bill-autopay
      en-upcoming-autopay en-collect en-limit-offer en-card-bill en-fraud-warning
      hg-upcoming-emi hg-collect hg-utility-bill hi-atm-limit hi-fraud-warning
      en-upi-credit-vpa en-card-bill-received en-neft-credit-info en-charge-taken
      en-standing-instruction hg-upi-credit-mile en-balance-only en-min-balance-notice`,
    P: "en-offer",
  };
  const endingOf = new Map(
    Object.entries(ENDINGS).flatMap(([ending, ids]) =>
      ids.split(/\s+/).map((id): [string, string] => [id, ending]),
    ),
  );

  test("every message of a family ends in the letter that the rule gives", () => {
    const banks = rows.filter(({ message }) => message.kind !== "fake-credit");
    for (const { message } of banks) {
      const [, ending] = /^[A-Z]{2}-[A-Z]{6}-([A-Z])$/.exec(message.sender) ?? [];
      expect(ending, `${message.id}: ${message.sender}`).toBe(endingOf.get(message.family));
    }
    expect(new Set(banks.map(({ family }) => family.id))).toEqual(new Set(endingOf.keys()));
  });

  test("a kind that nobody has compared with the rule stops the build", () => {
    expect(() => endingFor("something new", "debit")).toThrow("something new");
  });

  test("a fake credit comes from a phone", () => {
    for (const { message } of rows.filter(({ message }) => message.kind === "fake-credit")) {
      expect(message.sender).toMatch(/^\+915\d{9}$/);
    }
  });
});

describe("dates and amounts make sense", () => {
  const real = (iso: string) => new Date(`${iso}T00:00:00Z`).toISOString().slice(0, 10) === iso;

  test("a payment is never later than its message, and what is to come is", () => {
    for (const { message, slots } of rows) {
      expect(real(message.receivedOn)).toBe(true);
      for (const { name, value } of slots) {
        if (!["date", "later", "due", "past"].includes(name)) continue;
        expect(real(value)).toBe(true);
        if (name === "date") expect(value).toBe(message.receivedOn);
        if (name === "later" || name === "due") expect(value > message.receivedOn).toBe(true);
        if (name === "past") expect(value < message.receivedOn).toBe(true);
      }
    }
  });

  test("cash, cheques and salaries come only on days when banks are open", () => {
    const branch = rows.filter(({ message }) => ["cash-deposit", "cheque"].includes(message.kind));
    const salaries = rows.filter(({ message }) => message.kind === "salary");
    expect(branch.length * salaries.length).toBeGreaterThan(0);
    for (const { message } of [...branch, ...salaries]) {
      const date = new Date(`${message.receivedOn}T00:00:00Z`);
      const saturday = date.getUTCDay() === 6 ? Math.ceil(date.getUTCDate() / 7) : 0;
      expect(date.getUTCDay(), `${message.id} is on a Sunday`).not.toBe(0);
      expect([2, 4], `${message.id} is on a closed Saturday`).not.toContain(saturday);
      expect(["01-26", "04-01", "08-15", "10-02"]).not.toContain(message.receivedOn.slice(5));
    }
  });

  test("a payment reference holds the day of its message", () => {
    const refs = rows.flatMap(({ message, slots }) =>
      slots
        .filter(({ name }) => name === "ref" || name === "utr")
        .map(({ name, text }) => ({ name, text, on: message.receivedOn })),
    );
    expect(refs.length).toBeGreaterThan(0);
    for (const { name, text, on } of refs) {
      const day = (Date.parse(on) - Date.parse(`${on.slice(0, 4)}-01-01`)) / 86_400_000 + 1;
      const three = String(day).padStart(3, "0");
      const start = name === "ref" ? `${on[3]}${three}` : `N${three}${on.slice(2, 4)}`;
      expect(text.startsWith(start), `${text} on ${on}`).toBe(true);
    }
  });

  test("a balance after a credit is at least the credit, and a minimum due is a part", () => {
    for (const { message, slots } of rows) {
      const paise = (name: string) => Number(slots.find((slot) => slot.name === name)?.value);
      expect(paise("amount") > 0 || Number.isNaN(paise("amount"))).toBe(true);
      if (message.gold.direction === "credit" && slots.some((s) => s.name === "balance")) {
        expect(paise("balance")).toBeGreaterThanOrEqual(paise("amount"));
      }
      if (slots.some((slot) => slot.name === "part")) {
        expect(paise("part")).toBeLessThan(paise("amount"));
      }
    }
  });
});

describe("banks", () => {
  test("30 names: 8 only in the sealed test, 4 only here, 18 in both", () => {
    const size = (set: string) => BANKS.filter((bank) => bank.set === set).length;
    expect([BANKS.length, size("sealed"), size("dev"), size("both")]).toEqual([30, 8, 4, 18]);
    expect(new Set(BANKS.map((bank) => bank.sender)).size).toBe(30);
  });

  test("a draw decided which banks are kept apart", () => {
    const names = (set: string) => BANKS.filter((bank) => bank.set === set).map((b) => b.name);
    expect(drawReserved()).toEqual({ sealed: names("sealed"), dev: names("dev") });
  });

  test("a bank kept for the sealed test is never here, and the 4 are marked", () => {
    const sets = new Map(BANKS.map((bank) => [bank.name, bank.set]));
    for (const { message } of rows) {
      expect(sets.get(message.bank)).not.toBe("sealed");
      expect(message.reservedBank).toBe(sets.get(message.bank) === "dev");
    }
    // Every bank that may be used is.
    const used = new Set(rows.map(({ message }) => message.bank));
    expect(used.size).toBe(bankNames("dev").length + 1);
    expect(used).toContain(UNNAMED_BANK);
  });
});

test("only banks known to charge for a low balance announce it", () => {
  // Read in each bank's own list of charges on 2026-12-23. See docs/provenance.md.
  const charging = ["Axis Bank", "Bandhan Bank", "Federal Bank", "ICICI Bank", "IndusInd Bank"];
  const banks = rows
    .filter(({ message }) => message.kind === "low-balance")
    .map(({ message }) => message.bank);
  expect(banks.sort()).toEqual(charging);
});

describe("fraud names nobody", () => {
  const apps =
    "paytm,phonepe,phone pe,google pay,gpay,bhim,cred,amazon pay,mobikwik,freecharge,whatsapp,navi,slice,jupiter,lazypay,simpl,ola money,airtel money,payzapp,yono,rbi,reserve bank,npci,पेटीएम,फोनपे,फोन पे,गूगल पे,भीम,मोबिक्विक,फ्रीचार्ज,व्हाट्सएप,अमेजन पे,रिजर्व बैंक".split(
      ",",
    );
  const names = [
    ...BANKS.flatMap((bank) => [bank.name, bank.short, bank.hi, bank.sender]),
    ...shops.flatMap((shop) => [shop.name, ...(shop.hi ? [shop.hi] : [])]),
    ...apps,
  ].map((name) => name.toLowerCase());
  const namesSomeone = (text: string) => {
    const padded = ` ${text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `;
    return names.some((name) => padded.includes(` ${name.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")} `));
  };
  const fraud = rows.filter(({ message }) =>
    ["fake-credit", "fraud-warning"].includes(message.kind),
  );

  test("no real bank or shop in the text, the sender or the bank column", () => {
    expect(fraud.length).toBeGreaterThan(0);
    for (const { message } of fraud) {
      expect(namesSomeone(`${message.sender} ${message.text}`), message.text).toBe(false);
      expect(message.bank).toBe(UNNAMED_BANK);
    }
  });

  test("the check above does find names", () => {
    expect(namesSomeone("VM-HDFCBK hello")).toBe(true);
    expect(namesSomeone("Pay swiggy, now")).toBe(true);
    expect(namesSomeone("Open MobiKwik now")).toBe(true);
    expect(namesSomeone("Open Paytm now")).toBe(true);
    expect(namesSomeone("Send it to somebodytest4821@paytm")).toBe(true);
    expect(namesSomeone("पेटीएम खोलें")).toBe(true);
    expect(namesSomeone("भारतीय स्टेट बैंक से")).toBe(true);
  });
});

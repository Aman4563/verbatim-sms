import type { Direction, Gold, Span } from "../core/types.ts";
import type { Random } from "./random.ts";
import {
  type Bank,
  EMPLOYERS,
  HELPLINE,
  ID_ENDINGS,
  INVENTED_ENDINGS,
  LINKS,
  LOW_BALANCE_CHARGE,
  MONEY,
  type Money,
  type MoneyKind,
  type Named,
  PEOPLE,
  PLACES,
  SHOPS,
  type ShopGroup,
} from "./values.ts";

/** A filled-in place of a template: `text` stands at `start` to `end`, and `value` is what it means. */
export interface Slot extends Span {
  name: string;
  /** Paise for money, an ISO date for dates, otherwise the text itself. */
  value: string;
  text: string;
  /** The accepted Latin names of a shop that the text writes in Hindi letters. */
  latin?: readonly string[];
}

/**
 * When a message can be sent. Interest comes at the end of a quarter, a bank's charges in the first days
 * of one, salaries near a month's end. What a branch does needs a working day.
 */
export type Days = "any" | "working" | "quarter-end" | "quarter-start" | "month-end";

/** All values that one message may use. They don't depend on the wording. */
export interface Scene {
  bank: Bank | null;
  sentOn: string;
  values: Record<string, string>;
  /** The Latin names that count for the shop. */
  latin: readonly string[];
}

const DAY = 24 * 60 * 60 * 1000;
const FIRST_DAY = Date.UTC(2026, 0, 5);
const LAST_DAY = Date.UTC(2026, 11, 20);
const QUARTER_ENDS = ["2026-03-31", "2026-06-30", "2026-09-30"];
const QUARTER_STARTS = ["2026-01-05", "2026-04-02", "2026-07-01", "2026-10-01"];
const MONTH_ENDS = ["2026-01-30", "2026-03-31", "2026-05-29", "2026-08-31", "2026-10-30"];

const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);
const addDays = (iso: string, days: number) => isoDate(Date.parse(iso) + days * DAY);
/** The day's number in its year, from 1. */
const dayOfYear = (iso: string) =>
  (Date.parse(iso) - Date.parse(`${iso.slice(0, 4)}-01-01`)) / DAY + 1;

const amountFrom = (random: Random, money: Money) =>
  "among" in money
    ? random.pick(money.among)
    : money.min + money.step * random.whole(0, Math.round((money.max - money.min) / money.step));

/** 1 April is when banks close their yearly accounts. The others are national holidays. */
const CLOSED_DATES = ["01-26", "04-01", "08-15", "10-02"];

/** Banks also close on Sundays and on the second and fourth Saturday. */
function isClosed(iso: string): boolean {
  const date = new Date(iso);
  const week = Math.ceil(date.getUTCDate() / 7);
  const closedSaturday = date.getUTCDay() === 6 && (week === 2 || week === 4);
  return date.getUTCDay() === 0 || closedSaturday || CLOSED_DATES.includes(iso.slice(5));
}

function sendDay(random: Random, days: Days): string {
  if (days === "quarter-end") return random.pick(QUARTER_ENDS);
  if (days === "quarter-start") return addDays(random.pick(QUARTER_STARTS), random.whole(0, 5));
  if (days === "month-end") return random.pick(MONTH_ENDS);
  let day = isoDate(FIRST_DAY + DAY * random.whole(0, (LAST_DAY - FIRST_DAY) / DAY));
  while (days === "working" && isClosed(day)) day = addDays(day, 1);
  return day;
}

const isShopGroup = (money: ShopGroup | MoneyKind): money is ShopGroup => money in SHOPS;

/** `random` is the message's own. `order` is the family's, so that its messages differ in names. */
export function makeScene(
  random: Random,
  order: Random,
  index: number,
  options: {
    bank: Bank | null;
    money: ShopGroup | MoneyKind;
    days: Days;
    /** The message tells the reader to send money to the ID that it shows. */
    saysSendTo?: boolean;
  },
): Scene {
  const nth = (items: readonly Named[]) => {
    const item = order.shuffle(items)[index % items.length];
    if (item === undefined) throw new Error("an empty list");
    return item;
  };
  const { money, days, bank } = options;
  const group = isShopGroup(money) ? SHOPS[money] : SHOPS.retail;
  const [shop, person, employer, place] = [group.shops, PEOPLE, EMPLOYERS, PLACES].map(nth) as [
    Named,
    Named,
    Named,
    Named,
  ];
  const sentOn = sendDay(random, days);
  const amount = amountFrom(random, isShopGroup(money) ? group.money : MONEY[money]);
  const balance = random.whole(31_207, 9_640_000);
  const limit = 500_000 * random.whole(5, 60);
  const day = String(dayOfYear(sentOn)).padStart(3, "0");
  const two = (value: number) => String(value).padStart(2, "0");
  const letters = (count: number) =>
    Array.from({ length: count }, () => random.pick([..."BCDFGHJKLMNPQRSTVWXZ"])).join("");
  const [first = "", last = ""] = person.name.toLowerCase().split(" ");

  const values: Record<string, string> = {
    amount: String(amount),
    // The account after the payment. After a credit it holds at least that credit.
    balance: String(balance),
    balanceAfterCredit: String(balance + amount),
    limit: String(limit),
    oldLimit: String(limit - 500_000 * random.whole(1, 4)),
    available: String(random.whole(850_000, 24_500_000)),
    // The least that must be paid of a card bill.
    part: String(Math.ceil((amount * 0.05) / 100) * 100),
    acct: random.digits(4),
    card: random.digits(4),
    other: random.digits(4),
    date: sentOn,
    later: addDays(sentOn, random.whole(2, 6)),
    due: addDays(sentOn, random.whole(12, 19)),
    past: addDays(sentOn, -random.whole(2, 6)),
    time: `${two(random.whole(8, 22))}:${two(random.whole(0, 59))}:${two(random.whole(0, 59))}`,
    // UPI and IMPS references start with the last digit of the year and the day's number.
    ref: `6${day}${random.digits(8)}`,
    utr: `N${day}26${random.digits(9)}`,
    code: letters(3) + random.digits(7),
    otp: random.digits(6),
    cheque: random.digits(6),
    customer: random.digits(9),
    phone: `5${random.digits(9)}`,
    help: HELPLINE,
    link: `https://${random.pick(LINKS)}.example/${random.digits(5)}`,
  };
  // The sender's first letters are drawn after these, so they always take 14 draws: 1, 11, 1 and 1.
  const endings: readonly string[] = options.saysSendTo ? INVENTED_ENDINGS : ID_ENDINGS;
  const shopEnding = random.pick(endings);
  const spare = random.digits(11);
  const personName = random.pick([first + last, last, first.slice(0, 1) + last]);
  const personEnding = random.pick(endings);
  const shopName = shop.name.toLowerCase().replace(/[^a-z]/g, "");
  values["shop.vpa"] = `${shopName}test${spare.slice(0, 4)}@${shopEnding}`;
  values["person.vpa"] = `${personName}test${spare.slice(4, 8)}@${personEnding}`;
  // Worked out from the values above. A new draw here would change every message that exists.
  // A payment to a card adds to the limit that is left.
  values.availableAfterCredit = String(Number(values.available) + amount);
  values.instruction = (values.customer ?? "").slice(-8);
  if (money === "minBalance") {
    values.minimum = String(amount);
    values.low = String(balance % amount);
    values.charge = String(LOW_BALANCE_CHARGE[amount]);
  }
  const people: Record<string, Named> = { shop, person, employer, place };
  for (const [name, { name: latin, hi }] of Object.entries(people)) {
    values[name] = latin;
    if (hi !== undefined) values[`${name}.hi`] = hi;
  }
  if (bank !== null) {
    values.bank = bank.name;
    values["bank.short"] = bank.short;
    values["bank.hi"] = bank.hi;
  }
  return { bank, sentOn, values, latin: [shop.name, ...(shop.also ?? [])] };
}

const MONTHS =
  "January February March April May June July August September October November December"
    .split(" ")
    .map((name) => name.slice(0, 3));
const HINDI_MONTHS = "जनवरी फरवरी मार्च अप्रैल मई जून जुलाई अगस्त सितंबर अक्टूबर नवंबर दिसंबर".split(" ");

/** 1234567 paise as 12,345.67, or without commas. */
function writeMoney(paise: number, style: string): string {
  const whole = String(Math.floor(paise / 100));
  const cents = String(paise % 100).padStart(2, "0");
  // Indian groups: the last three digits, then pairs.
  const grouped = whole.replace(/\B(?=(?:\d{2})*\d{3}$)/g, ",");
  const rupees = style.startsWith("plain") ? whole : grouped;
  // "short" drops the decimals if there are none.
  return style.endsWith("short") && cents === "00" ? rupees : `${rupees}.${cents}`;
}

function writeDate(iso: string, style: string): string {
  const [year = "", month = "", day = ""] = iso.split("-");
  const name = MONTHS[Number(month) - 1] ?? "";
  const parts: Record<string, string> = {
    yyyy: year,
    yy: year.slice(2),
    MMM: name.toUpperCase(),
    Mmm: name,
    HM: HINDI_MONTHS[Number(month) - 1] ?? "",
    MM: month,
    dd: day,
    d: String(Number(day)),
  };
  return style.replace(/yyyy|yy|MMM|Mmm|HM|MM|dd|d/g, (part) => parts[part] ?? "");
}

function writeTime(time: string, style: string): string {
  const [hours = "", minutes = "", seconds = ""] = time.split(":");
  const parts: Record<string, string> = {
    HH: hours,
    h: String(Number(hours) % 12 || 12),
    mm: minutes,
    ss: seconds,
    a: Number(hours) < 12 ? "am" : "pm",
    A: Number(hours) < 12 ? "AM" : "PM",
  };
  return style.replace(/HH|h|mm|ss|a|A/g, (part) => parts[part] ?? "");
}

const toDevanagari = (text: string) =>
  text.replace(/[0-9]/g, (digit) => String.fromCodePoint(0x966 + Number(digit)));

const MONEY_SLOT = /^(?:amount|balance|limit|oldLimit|available|part|minimum|low|charge)$/;
const DATE_SLOT = /^(?:date|later|due|past)$/;
const DIGITS_SLOT = /^(acct|card|other)\.([234])$/;

function write(name: string, value: string, style: string | undefined): string {
  const unknown = () => new Error(`unknown style "${style}" for {${name}}`);
  if (MONEY_SLOT.test(name)) {
    if (style !== undefined && !/^(?:plain|short|plain-short)$/.test(style)) throw unknown();
    return writeMoney(Number(value), style ?? "");
  }
  if (DATE_SLOT.test(name)) {
    if (style === undefined || !/^(?:yyyy|yy|MMM|Mmm|HM|MM|dd|d|[-/ ,.])+$/.test(style))
      throw unknown();
    return writeDate(value, style);
  }
  if (name === "time") {
    if (style === undefined || !/^(?:HH|h):mm(?::ss)?(?: ?[aA])?$/.test(style)) throw unknown();
    return writeTime(value, style);
  }
  if (style === undefined) return value;
  if (style === "upper") return value.toUpperCase();
  throw unknown();
}

/**
 * Fill a template. A place is written `{name}`, `{name|style}` or, for Devanagari digits,
 * `{name|style|deva}`. `{=debited}` marks a word that gives the direction.
 */
export function fillTemplate(
  template: string,
  scene: Scene,
  direction: Direction,
): { text: string; slots: Slot[] } {
  const slots: Slot[] = [];
  let text = "";
  let done = 0;
  for (const match of template.matchAll(/\{([^}]*)\}/g)) {
    text += template.slice(done, match.index).normalize("NFC");
    done = match.index + match[0].length;
    const inside = match[1] ?? "";
    let slot: Omit<Slot, keyof Span>;
    if (inside.startsWith("=")) {
      const word = inside.slice(1).normalize("NFC");
      slot = { name: "said", value: word, text: word };
    } else {
      const parts = inside.split("|");
      const deva = parts.at(-1) === "deva";
      const [name = "", style] = deva ? parts.slice(0, -1) : parts;
      const [, digits, count] = DIGITS_SLOT.exec(name) ?? [];
      const grows = direction === "credit" && (name === "balance" || name === "available");
      const key = grows ? `${name}AfterCredit` : name;
      const whole = scene.values[digits ?? key];
      if (whole === undefined) throw new Error(`unknown place {${name}}`);
      const value = (count === undefined ? whole : whole.slice(-Number(count))).normalize("NFC");
      const written = write(name, value, style || undefined).normalize("NFC");
      slot = { name: digits ?? name, value, text: deva ? toDevanagari(written) : written };
      if (name === "shop.hi") slot.latin = scene.latin;
    }
    slots.push({ ...slot, start: text.length, end: text.length + slot.text.length });
    text += slot.text;
  }
  return { text: text + template.slice(done).normalize("NFC"), slots };
}

const PAYEES = ["shop", "person", "employer"];
const isPayee = ({ name }: Slot) => PAYEES.includes(name.split(".")[0] ?? "");
const unique = (items: string[]) => [...new Set(items)];

/** The label of a payment. Each value and its place come from the slot that holds it. */
function payment(direction: "debit" | "credit", slots: Slot[]): Gold {
  const spansOf = (chosen: Slot[]) => chosen.map(({ start, end }) => ({ start, end }));
  const amounts = slots.filter(({ name }) => name === "amount");
  // "other" is somebody else's account, so it is no answer.
  const accounts = slots.filter(({ name }) => name === "acct" || name === "card");
  const payees = slots.filter(isPayee);
  return {
    direction,
    amountPaise: amounts[0] === undefined ? null : Number(amounts[0].value),
    accountTail: unique(accounts.map(({ value }) => value)),
    // A brand has a Latin name of its own. A person's name counts only as written.
    counterparty: unique([
      ...payees.map(({ text }) => text),
      ...payees.flatMap(({ latin }) => latin ?? []),
    ]),
    spans: {
      direction: spansOf(slots.filter(({ name }) => name === "said")),
      amountPaise: spansOf(amounts),
      accountTail: spansOf(accounts),
      counterparty: spansOf(payees),
    },
  };
}

export const debit = (slots: Slot[]): Gold => payment("debit", slots);
export const credit = (slots: Slot[]): Gold => payment("credit", slots);
/** No payment was made, so the values that the message quotes are no answer. */
export const nothing = (_slots: Slot[]): Gold => ({
  direction: "none",
  amountPaise: null,
  accountTail: [],
  counterparty: [],
  spans: {},
});

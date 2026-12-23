/**
 * The rules that the public messages meet in the tests, for a set that no test can see. A problem names a
 * family and a rule, and never quotes a text.
 */
import { assertReasons } from "../src/check/words.ts";
import { accountDigits, toPaise } from "../src/core/normalise.ts";
import { isScored, scoreMessage } from "../src/core/score.ts";
import type { Message } from "../src/core/types.ts";
import { type Family, fill, PER_FAMILY } from "../src/messages/build.ts";
import { sharedWith } from "../src/messages/seal.ts";
import { nothing, type Slot } from "../src/messages/slots.ts";
import {
  BANKS,
  EMPLOYERS,
  ID_ENDINGS,
  INVENTED_ENDINGS,
  PEOPLE,
  PLACES,
  SAYS_SEND_TO,
  SHOPS,
  UNNAMED_BANK,
} from "../src/messages/values.ts";
import { scanPrivacy } from "./privacy-scan.ts";

interface Row {
  family: Family;
  message: Message;
  slots: Slot[];
}
/** True if the row breaks the rule. */
type Rule = (row: Row) => boolean;

const FRAUD = ["fake-credit", "fraud-warning"];
/** Banks whose own list of charges has one for a low balance. See docs/provenance.md. */
const CHARGE_LOW_BALANCE = [
  "Axis Bank",
  "Bandhan Bank",
  "Federal Bank",
  "ICICI Bank",
  "IndusInd Bank",
];
const APPS =
  "paytm,phonepe,phone pe,google pay,gpay,bhim,cred,amazon pay,mobikwik,freecharge,whatsapp,navi,slice,jupiter,lazypay,simpl,ola money,airtel money,payzapp,yono,rbi,reserve bank,npci,पेटीएम,फोनपे,फोन पे,गूगल पे,भीम,मोबिक्विक,फ्रीचार्ज,व्हाट्सएप,अमेजन पे,रिजर्व बैंक".split(
    ",",
  );
const SHOP_LIST = Object.values(SHOPS).flatMap(({ shops }): { name: string; hi?: string }[] => [
  ...shops,
]);
const wordsOnly = (text: string) =>
  ` ${text
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()} `;
const REAL_NAMES = [
  ...BANKS.flatMap(({ name, short, hi, sender }) => [name, short, hi, sender]),
  ...SHOP_LIST.flatMap(({ name, hi }) => [name, hi ?? name]),
  ...APPS,
].map(wordsOnly);

const formsOf = (items: readonly { name: string; hi?: string }[]) =>
  new Set(items.flatMap(({ name, hi }) => [name, hi ?? name]).map((name) => name.toLowerCase()));
const LISTS: Record<string, Set<string>> = {
  shop: formsOf(SHOP_LIST),
  person: formsOf(PEOPLE),
  employer: formsOf(EMPLOYERS),
  place: formsOf(PLACES),
};
const PAYMENT_ID = new RegExp(
  `^[a-z]+test\\d{4}@(?:${[...ID_ENDINGS, ...INVENTED_ENDINGS].join("|")})$`,
);
/** Sums that a message quotes but that nobody paid. */
const TRAPS = ["available", "balance", "charge", "limit", "low", "minimum", "oldLimit", "part"];

function isClosedDay(iso: string): boolean {
  const date = new Date(`${iso}T00:00:00Z`);
  const week = Math.ceil(date.getUTCDate() / 7);
  const closedSaturday = date.getUTCDay() === 6 && (week === 2 || week === 4);
  const holiday = ["01-26", "04-01", "08-15", "10-02"].includes(iso.slice(5));
  return date.getUTCDay() === 0 || closedSaturday || holiday;
}

const same = (a: Iterable<unknown>, b: Iterable<unknown>) =>
  JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort());

function labelIsOff({ message: { text, gold }, slots }: Row): boolean {
  if (gold.direction === "none") return JSON.stringify(gold) !== JSON.stringify(nothing([]));
  const at = (field: keyof typeof gold.spans) =>
    (gold.spans[field] ?? []).map(({ start, end }) => text.slice(start, end));
  // A brand in Hindi letters may also be given by its own Latin names, which aren't in the text.
  const latin = slots.flatMap(({ latin = [] }) => latin);
  const written = at("counterparty");
  const unwritten = gold.counterparty.filter((form) => !written.includes(form));
  return (
    at("direction").length === 0 ||
    !same(at("amountPaise").map(toPaise), [gold.amountPaise]) ||
    at("amountPaise").length !== 1 ||
    !same(at("accountTail").map(accountDigits), gold.accountTail) ||
    !written.every((form) => gold.counterparty.includes(form)) ||
    !unwritten.every((form) => latin.includes(form)) ||
    (gold.spans.accountTail ?? []).some(({ start, end }) =>
      /\p{Nd}/u.test(text.slice(Math.max(0, start - 1), start) + text.slice(end, end + 1)),
    )
  );
}

function trapIsRight({ message: { gold }, slots }: Row): boolean {
  const fields = ["direction", "amountPaise", "accountTail", "counterparty"] as const;
  return slots
    .filter(({ name }) => TRAPS.includes(name))
    .some(
      ({ value }) =>
        scoreMessage(gold, {
          direction: gold.direction === "none" ? "debit" : gold.direction,
          amountPaise: Number(value),
          accountTail: gold.accountTail[0] ?? null,
          counterparty: gold.counterparty[0] ?? null,
          offered: [...fields],
        }).coreExact,
    );
}

const RULES: Record<string, Rule> = {
  "is not marked as sealed": ({ family }) => family.split !== "sealed",
  "has a digit, link or payment ID typed by hand": ({ family }) =>
    /\p{Nd}{3}|@\w|:\/\//u.test(family.template.replace(/\{[^}]*\}/g, "")),
  "has a value that could be private": ({ message }) =>
    scanPrivacy(`${message.sender}\n${message.text}`).length > 0,
  "has a value from outside the lists": ({ slots }) =>
    slots.some(({ name, text }) =>
      name.endsWith(".vpa")
        ? !PAYMENT_ID.test(text)
        : LISTS[name.split(".")[0] ?? ""]?.has(text.toLowerCase()) === false,
    ),
  "has stray spaces, braces or another Unicode form": ({ message: { text } }) =>
    text !== text.normalize("NFC") || / {2}|^\s|\s$| \n|[{}]/.test(text),
  "has a label that doesn't fit its text": labelIsOff,
  "can't be scored": ({ message }) => !isScored(message),
  "would be right with a balance or limit as the amount": trapIsRight,
  "names a real bank, shop or app in a fraud message": ({ family, message }) => {
    if (!FRAUD.includes(family.kind)) return false;
    const text = wordsOnly(`${message.sender} ${message.text}`);
    return message.bank !== UNNAMED_BANK || REAL_NAMES.some((name) => text.includes(name));
  },
  "is a fake that comes from a bank's sender, or the other way round": ({ family }) =>
    (family.fromPhone === true) !== (family.kind === "fake-credit"),
  "shows a payment ID beside no payment": ({ family, message, slots }) =>
    message.gold.direction === "none" &&
    ![...SAYS_SEND_TO, "collect-request"].includes(family.kind) &&
    slots.some(({ name }) => name.endsWith(".vpa")),
  "uses a bank that only the public set has": ({ message }) =>
    BANKS.some(({ name, set }) => name === message.bank && set === "dev"),
  "has a low-balance charge at a bank not known to take one": ({ family, message }) =>
    family.kind === "low-balance" && !CHARGE_LOW_BALANCE.includes(message.bank),
  "needs an open bank on a day when banks are closed": ({ family, message }) =>
    ["cash-deposit", "cheque", "salary"].includes(family.kind) && isClosedDay(message.receivedOn),
  "asks for a consumer number that the supplier doesn't use": ({ message: { text } }) =>
    /consumer no/i.test(text) && /Airtel|Jio|ACT/.test(text),
  "has a dot under a Hindi letter other than ड़ and ढ़": ({ message: { text } }) =>
    /(?<![डढ])\u093c/u.test(text),
  'has "खाता" where Hindi needs "खाते"': ({ message: { text } }) =>
    /खाता(?:\s+(?:संख्या\s+)?[(X*.]*\p{Nd}+\)?)?\s+(?:से|में|को|पर|का|की|के)(?!\p{L})/u.test(text),
  "names a bank in Latin letters in Hindi": ({ message }) =>
    message.lang === "hi" &&
    BANKS.some(({ name, short }) => message.text.includes(name) || message.text.includes(short)),
  "has a kind without a reason in the label guide": ({ message }) => {
    try {
      assertReasons([message]);
      return false;
    } catch {
      return true;
    }
  },
};

/** Every rule that a family breaks, once each. */
export function brokenRules(families: Family[], seed: number): string[] {
  const problems = new Set<string>();
  for (const family of families) {
    for (let i = 0; i < PER_FAMILY; i += 1) {
      const row: Row = { family, ...fill(family, seed, i) };
      for (const [rule, isBroken] of Object.entries(RULES)) {
        if (isBroken(row)) problems.add(`${family.id}: ${rule}`);
      }
    }
  }
  return [...problems];
}

/** Families of one set that share their wording although each claims a root of its own. */
export function alike(messages: Message[]): string[] {
  const rows = Map.groupBy(messages, ({ root }) => root);
  return [...rows].flatMap(([root, own], i) => {
    const later = [...rows.values()].slice(i + 1).flat();
    return sharedWith(own, later).map(
      ({ family, reason, score }) => `${family}: root ${root} is not its own (${reason}, ${score})`,
    );
  });
}

/** How the families are spread. `halves` lists what doesn't use the unseen banks for half of its families. */
export function layout(families: Family[]) {
  const unseen = new Set(BANKS.filter(({ set }) => set === "sealed").map(({ name }) => name));
  const roots = (items: Family[]) => new Set(items.map(({ root }) => root)).size;
  const kinds = [...Map.groupBy(families, ({ kind }) => kind)].sort(([a], [b]) => (a < b ? -1 : 1));
  const languages = (["en", "hinglish", "hi"] as const).map((lang) => {
    const own = families.filter((family) => family.lang === lang);
    const other = own.filter(({ gold }) => gold === nothing);
    const paid = own.filter(({ gold }) => gold !== nothing);
    const onlyUnseen = (items: Family[]) =>
      items.filter(({ banks }) => banks.every((name) => unseen.has(name))).length;
    const counts = {
      families: own.length,
      roots: roots(own),
      messages: own.length * PER_FAMILY,
      payments: paid.length * PER_FAMILY,
      others: other.length * PER_FAMILY,
      onlyUnseenBanks: { payments: onlyUnseen(paid), others: onlyUnseen(other) },
    };
    return [lang, counts] as const;
  });
  return {
    families: families.length,
    messages: families.length * PER_FAMILY,
    roots: roots(families),
    rootsInEnglishAndHinglish: roots(families.filter(({ lang }) => lang !== "hi")),
    languages: Object.fromEntries(languages),
    familiesByKind: Object.fromEntries(kinds.map(([kind, items]) => [kind, items.length])),
  };
}

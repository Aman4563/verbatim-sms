import { describe, expect, test } from "vitest";
import { scanPrivacy } from "../scripts/privacy-scan.ts";
import { plainDigits } from "../src/core/digits.ts";
import { DEV_SEED, fill } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import type { Slot } from "../src/messages/slots.ts";
import {
  BANKS,
  drawReserved,
  EMPLOYERS,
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
  phone: /^5\d{9}$/,
  help: /^1800 000 0000$/,
  link: /^https:\/\/[a-z-]+\.example\/[a-z0-9]+$/,
};

function isInvented({ name, text }: Slot): boolean {
  if (name.endsWith(".vpa")) return /^[a-z0-9.]+@example(?:bank|upi|pay)$/.test(text);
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
    expect(isInvented(slot("unknown", "1"))).toBe(false);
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

describe("senders", () => {
  test("a bank's sender ends in the letter that the rule gives for the kind of message", () => {
    for (const { message } of rows.filter(({ message }) => message.kind !== "fake-credit")) {
      const [, ending = ""] = /^[A-Z]{2}-[A-Z]{6}-([A-Z])$/.exec(message.sender) ?? [];
      const allowed =
        message.kind === "offer"
          ? "P"
          : message.kind === "otp"
            ? "T"
            : message.gold.direction !== "none" ||
                ["declined", "reversal-pending"].includes(message.kind)
              ? "TS"
              : "S";
      expect(allowed, `${message.id}: ${message.sender}`).toContain(ending || "missing");
    }
  });

  test("payment alerts use both endings", () => {
    const paid = rows.filter(({ message }) => message.gold.direction !== "none");
    const endings = new Set(paid.map(({ message }) => message.sender.slice(-2)));
    expect(endings).toEqual(new Set(["-T", "-S"]));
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

  test("a branch takes cash and clears cheques only on days when it is open", () => {
    const branch = rows.filter(({ message }) => ["cash-deposit", "cheque"].includes(message.kind));
    expect(branch).toHaveLength(15);
    for (const { message } of branch) {
      const date = new Date(`${message.receivedOn}T00:00:00Z`);
      const saturday = date.getUTCDay() === 6 ? Math.ceil(date.getUTCDate() / 7) : 0;
      expect(date.getUTCDay(), `${message.id} is on a Sunday`).not.toBe(0);
      expect([2, 4], `${message.id} is on a closed Saturday`).not.toContain(saturday);
      expect(["01-26", "08-15", "10-02"]).not.toContain(message.receivedOn.slice(5));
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
    expect(used.size).toBe(23);
    expect(used).toContain(UNNAMED_BANK);
  });
});

describe("fraud names nobody", () => {
  const apps = ["paytm", "phonepe", "google pay", "gpay", "bhim", "cred", "amazon", "rbi", "npci"];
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
    expect(fraud).toHaveLength(20);
    for (const { message } of fraud) {
      expect(namesSomeone(`${message.sender} ${message.text}`), message.text).toBe(false);
      expect(message.bank).toBe(UNNAMED_BANK);
    }
  });

  test("the check above does find names", () => {
    expect(namesSomeone("VM-HDFCBK hello")).toBe(true);
    expect(namesSomeone("Pay swiggy, now")).toBe(true);
    expect(namesSomeone("भारतीय स्टेट बैंक से")).toBe(true);
  });
});

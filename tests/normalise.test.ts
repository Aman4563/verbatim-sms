import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { accountDigits, nameKey, toPaise } from "../src/core/normalise.ts";

describe("toPaise", () => {
  test.each([
    ["Rs.1,23,456.50", 12345650],
    ["₹24,501.00", 2450100],
    ["INR 180.5", 18050],
    ["रु.१,२००", 120000],
    ["Rs.50", 5000],
    ["Rs. 50", 5000],
    ["rs 50/-", 5000],
    ["Re.1", 100],
    ["₹\u00a01,000", 100000],
    ["500 रुपये", 50000],
    ["1,234,567.89", 123456789],
    ["1,00,00,000", 1000000000],
    ["1.10", 110],
    ["4.35", 435],
    ["0.29", 29],
    ["0", 0],
    [" 899 ", 89900],
  ])("%s", (text, paise) => {
    expect(toPaise(text)).toBe(paise);
  });

  test.each([
    ["a unit word", "1.5 lakh"],
    ["a unit letter", "5k"],
    ["crore", "Rs 2 Cr"],
    ["a range", "100-200"],
    ["two amounts", "Rs.500 Rs.600"],
    ["other words", "Rs.500 debited"],
    ["another currency", "$20"],
    ["another currency code", "USD 20"],
    ["a cut-off group", "24,50"],
    ["single-digit groups", "1,2,3"],
    ["a group cut to nothing", "24,"],
    ["mixed-up groups", "1234,567"],
    ["a decimal comma", "1.234,50"],
    ["three decimals", "180.505"],
    ["no digits before the point", "Rs .50"],
    ["a sign", "-500"],
    ["an exponent", "1e5"],
    ["only a marker", "Rs."],
    ["nothing", ""],
    ["more than an integer holds", "99999999999999999"],
  ])("is null for %s", (_, text) => {
    expect(toPaise(text)).toBeNull();
  });

  test("reads back every amount, however it is written", async () => {
    const amounts = fc.integer({ min: 0, max: 10 ** 13 });
    const markers = fc.constantFrom("", "Rs.", "Rs ", "₹", "INR ", "रु.");
    const locales = fc.constantFrom("en-IN", "en-US", "hi-IN-u-nu-deva");
    await fc.assert(
      fc.property(amounts, markers, locales, fc.boolean(), (paise, marker, locale, grouped) => {
        const rupees = new Intl.NumberFormat(locale, {
          useGrouping: grouped,
          minimumFractionDigits: 2,
        });
        const decimal = `${Math.trunc(paise / 100)}.${String(paise % 100).padStart(2, "0")}`;
        expect(toPaise(marker + rupees.format(decimal as Intl.StringNumericLiteral))).toBe(paise);
      }),
    );
  });
});

describe("accountDigits", () => {
  test.each([
    ["4521", "4521"],
    ["XX4521", "4521"],
    ["A/c **521.", "521"],
    ["XXXX 5678 9012 4521", "4521"],
    ["5012345674521", "5012345674521"],
    ["12XX34", "34"],
    ["XX४५२१", "4521"],
    ["XXXX", ""],
    ["4521XX", ""],
  ])("%s", (text, digits) => {
    expect(accountDigits(text)).toBe(digits);
  });
});

describe("nameKey", () => {
  test.each([
    ["case", "SWIGGY", "Swiggy"],
    ["spacing", "  Big  Bazaar ", "BigBazaar"],
    ["a line break", "Big\nBazaar", "Big Bazaar"],
    ["outer punctuation", "'Swiggy.'", "Swiggy"],
    ["outer symbols", "|Swiggy|", "Swiggy"],
    ["accents written two ways", "Cafe\u0301", "Caf\u00e9"],
  ])("ignores %s", (_, a, b) => {
    expect(nameKey(a)).toBe(nameKey(b));
  });

  test.each([
    ["punctuation inside", "A.B Stores", "AB Stores"],
    ["a longer name", "Swiggy Instamart", "Swiggy"],
    ["a name and its payment ID", "swiggy@examplebank", "Swiggy"],
    ["a final Hindi vowel sign", "गीता", "गीत"],
  ])("keeps apart %s", (_, a, b) => {
    expect(nameKey(a)).not.toBe(nameKey(b));
  });

  test("is empty when nothing is left", () => {
    expect(nameKey(" - ")).toBe("");
  });
});

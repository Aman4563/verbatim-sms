import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { accountDigits, nameKey, rupeesToPaise, toPaise } from "../src/core/normalise.ts";

describe("toPaise", () => {
  test.each([
    ["Rs.1,23,456.50", 12345650],
    ["₹24,501.00", 2450100],
    ["INR 180.5", 18050],
    ["रु.१,२००", 120000],
    ["Rs.50", 5000],
    ["₨ 50", 5000],
    ["रू.५०", 5000],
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
    ["Rs.500.", 50000],
    ["Rs.500.50.", 50050],
    ["Rs 500/- only", 50000],
    ["Rs. 500 Only.", 50000],
    ["Rs:500", 50000],
    ["Rs. : 500", 50000],
    ["Rs.\u200b5\u200e00\ufeff", 50000],
    ["INR ১,২০০", 120000],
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

describe("rupeesToPaise", () => {
  test.each([
    [1.1, 110],
    [4.35, 435],
    [0.29, 29],
    [0.1 + 0.2, 30],
    [24501, 2450100],
    [1234567.89, 123456789],
    [0, 0],
    [-250, -25000],
    ["Rs.1,200", 120000],
    ["899.00", 89900],
  ])("%s", (rupees, paise) => {
    expect(rupeesToPaise(rupees)).toBe(paise);
  });

  test.each([[null], [undefined], [""], ["  "]])("%j is no amount", (value) => {
    expect(rupeesToPaise(value)).toBeNull();
  });

  test.each([
    [180.505],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [1e15],
    ["1.5 lakh"],
    [true],
    [{}],
  ])("%j can't be used, which is not the same as no amount", (value) => {
    expect(rupeesToPaise(value)).toBeNaN();
  });

  test("is exact for every amount that a tool can hold as a number", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 0, max: 10 ** 12 }), (paise) => {
        expect(rupeesToPaise(paise / 100)).toBe(paise);
        expect(rupeesToPaise(Number((paise / 100).toFixed(2)))).toBe(paise);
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
    ["4521 xxxx", ""],
    ["4521 X", ""],
    ["4521****", ""],
    ["4521*", "4521"],
    ["4521-SB", "4521"],
    ["XX4521 (Savings)", "4521"],
    ["XX4521 savings", "4521"],
    ["XX\u200b45\u200d21", "4521"],
    ["XX৪৫২১", "4521"],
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
    ["curly apostrophes", "Domino\u2019s", "Domino's"],
    ["other apostrophes", "Domino\u02bcs", "Domino\u2018s"],
    ["kinds of dash", "Coca\u2013Cola", "Coca-Cola"],
    ["a minus sign as a dash", "Coca\u2212Cola", "Coca\u2011Cola"],
    ["invisible characters", "\ufeffSwi\u200bggy\u00ad", "Swiggy"],
    ["non-breaking spaces", "Big\u00a0Bazaar", "Big Bazaar"],
    ["and for &", "Anand Medical & General", "Anand Medical and General"],
    ["AND in capitals", "MARKS AND SPENCER", "Marks & Spencer"],
    ["& without spaces", "Marks&Spencer", "Marks and Spencer"],
    ["two of them", "Salt & Pepper and Sons", "Salt and Pepper & Sons"],
    ["accents written two ways", "Cafe\u0301", "Caf\u00e9"],
  ])("ignores %s", (_, a, b) => {
    expect(nameKey(a)).toBe(nameKey(b));
  });

  test.each([
    ["punctuation inside", "A.B Stores", "AB Stores"],
    ["a missing apostrophe", "Domino's", "Dominos"],
    ["a longer name", "Swiggy Instamart", "Swiggy"],
    ["a name and its payment ID", "swiggy@examplebank", "Swiggy"],
    ["a final Hindi vowel sign", "गीता", "गीत"],
    ["and inside a word", "Sandy Stores", "S&y Stores"],
    ["and at the end of a word", "Band Baaja", "B& Baaja"],
    ["a joined word and an &", "LandT Finance", "L&T Finance"],
    ["a missing and", "Anand Medical General", "Anand Medical and General"],
    ["another word for and", "Anand Medical plus General", "Anand Medical & General"],
  ])("keeps apart %s", (_, a, b) => {
    expect(nameKey(a)).not.toBe(nameKey(b));
  });

  test("is empty when nothing is left", () => {
    expect(nameKey(" - ")).toBe("");
    expect(nameKey(" & ")).toBe("");
  });

  test('"and" alone is a word, not an empty answer', () => {
    expect(nameKey("and")).toBe("and");
    expect(nameKey("and Sons")).toBe("andsons");
  });
});

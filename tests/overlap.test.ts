import { describe, expect, test } from "vitest";
import type { Message } from "../src/core/types.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { copiedRuns, overlaps, STOCK_PHRASES, skeleton } from "../src/messages/overlap.ts";
import { nothing } from "../src/messages/slots.ts";

const message = (text: string, id = "a"): Message => ({
  id,
  split: "dev",
  family: id,
  root: id,
  bank: "HDFC Bank",
  reservedBank: false,
  lang: "en",
  kind: "upi",
  sender: "VM-HDFCBK",
  text,
  receivedOn: "2026-12-03",
  gold: nothing([]),
  origin: "test",
});
const reasons = (a: string, b: string) =>
  overlaps([message(a)], [message(b, "b")]).map((overlap) => overlap.reason);

test("a skeleton keeps the wording and drops the values", () => {
  const text = "Paid Rs.450 to Corner Shop";
  expect(
    skeleton(text, [
      { start: 8, end: 11 },
      { start: 15, end: 26 },
    ]),
  ).toBe("paid # to #");
  expect(skeleton("Paid INR 1,200.50 to SWIGGY", [])).toBe("paid # to #");
  // Vowel signs are part of a Hindi word, and digits may be Devanagari.
  expect(skeleton("खाते XX४५२१ से ₹५०० कटे", [])).toBe("खाते # से # कटे");
});

test("a name with an apostrophe is masked however the apostrophe is written", () => {
  for (const name of ["Domino's Pizza", "Domino’s Pizza", "DOMINOS PIZZA"]) {
    expect(skeleton(`Paid to ${name} today`, [])).toBe("paid to # today");
  }
});

test("a dot under a Hindi letter makes no difference", () => {
  expect(skeleton("तुरंत फ़ोन करें", [])).toBe(skeleton("तुरंत फोन करें", []));
  expect(skeleton("5 फ़रवरी को", [])).toBe("# को");
});

describe("overlap is caught", () => {
  const text =
    "HDFC Bank: Rs.450.00 went out of a/c XX4521 on 03-12-26 to Swiggy by UPI, ref 633712345678";

  test("the same phrasing with other numbers, bank and shop", () => {
    const other =
      "Canara Bank: INR 1,299 went out of A/C *0077 on 14 Aug 2026 to BIGBASKET by UPI. Ref 622687654321";
    expect(reasons(text, other)).toEqual(["same wording"]);
  });

  test("the same phrasing in Hindi", () => {
    expect(
      reasons(
        "आपके खाते XX4521 से ₹450 कट गए। -केनरा बैंक",
        "आपके खाते XX९८७६ से रु.१,२०० कट गए। -एचडीएफसी बैंक",
      ),
    ).toEqual(["same wording"]);
  });

  const words =
    "one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(
      " ",
    );
  test.each(words.map((_, i) => i))("one changed word in 20, at place %i", (i) => {
    expect(reasons(words.join(" "), words.with(i, "changed").join(" "))).toHaveLength(1);
  });

  test("most of a message inside a longer one", () => {
    const longer = `${words.join(" ")} and then a good many more words that the other one doesn't have at all`;
    expect(reasons(words.join(" "), longer)).toEqual(["shared runs"]);
  });

  test("a message pieced together from two others", () => {
    const [first, second] = [words.slice(0, 12), words.slice(10)].map((part) => part.join(" "));
    const found = overlaps(
      [message(words.join(" "))],
      [message(first ?? "", "b"), message(second ?? "", "c")],
    );
    expect(found).toHaveLength(1);
  });

  // The changed words stand apart, so few runs of five survive and only the 85% rule can decide.
  const changed = (length: number) => {
    const long = Array.from({ length }, (_, i) => `word${"abcdefghijklmnopqrstuvwxyzä"[i]}`);
    const other = long.map((word, i) => ([3, 9, 15, 21].includes(i) ? `new${word}` : word));
    return reasons(long.join(" "), other.join(" "));
  };
  test("4 changed words in 27 leave 85.2% and are caught", () => {
    expect(changed(27)).toEqual(["nearly the same"]);
  });
  test("4 changed words in 26 leave 84.6% and are not", () => {
    expect(changed(26)).toEqual([]);
  });

  test("two short messages with the same words", () => {
    expect(reasons("Paid Rs 5", "Paid Rs 900")).toEqual(["same wording"]);
  });

  test("other wording passes", () => {
    expect(reasons(text, "Swiggy got Rs.450.00 from you. Balance in 4521: Rs 9,000")).toEqual([]);
  });
});

test("a root that is in two sets is caught, although the words differ", () => {
  const mine = { ...message("Money sent to Swiggy"), root: "sent" };
  const theirs = { ...message("Swiggy ko paise bheje", "b"), root: "sent" };
  expect(overlaps([mine], [{ ...theirs, split: "sealed" }])).toEqual([
    { a: "a", b: "b", reason: "same root", length: 1 },
  ]);
  // In one set, two languages may share a root.
  expect(overlaps([mine], [theirs])).toEqual([]);
});

describe("copied runs", () => {
  const ours = [message("Rs.450 went out of a/c XX4521 on 03-12-26 to Swiggy by UPI")];

  test("8 words in a row are found, whatever the values and line breaks", () => {
    const source = String.raw`const sms = "Your INR 99 went out of A/C X12\non 1 Jan to SOME LONG SHOP NAME by upi ok";`;
    const [found] = copiedRuns(ours, [source]);
    expect(found?.length).toBeGreaterThanOrEqual(8);
  });

  test("a sentence that the source code joins from pieces is found", () => {
    expect(
      copiedRuns(ours, ['"went out of a/c XX1 " +\n  "on 1/1/26 to Zed by UPI"']),
    ).toHaveLength(1);
  });

  const copied = "its went out of a/c XX1 on 1/1/26 to Zed by UPI";
  test.each([
    ["\\'", String.raw`'it\'s went out of a/c XX1 on 1/1/26 to Zed by UPI'`],
    ["&#39;", copied.replace("its", "it&#39;s")],
    ["&amp;#39;", copied.replace("its", "it&amp;#39;s")],
    ["&apos;", copied.replace("its", "it&apos;s")],
    [String.raw`\u2019`, copied.replace("its", String.raw`it\u2019s`)],
  ])("an apostrophe written as %s doesn't hide a copy", (_, source) => {
    const [found] = copiedRuns(
      [message("It's went out of a/c XX4521 on 03-12-26 to Swiggy")],
      [source],
    );
    expect(found?.length).toBe(8);
  });

  test.each([
    [
      "a line comment",
      '"went out of " + // the account, in full\n  "a/c XX1 on 1/1/26 to Zed by UPI"',
    ],
    [
      "a block comment",
      '"went out of " /* the account\n in full */ +\n "a/c XX1 on 1/1/26 to Zed by UPI"',
    ],
    [
      "a Python comment",
      '"went out of "  # the account, in full\n  "a/c XX1 on 1/1/26 to Zed by UPI"',
    ],
  ])("a sentence joined across %s is found", (_, source) => {
    expect(copiedRuns(ours, [source])).toHaveLength(1);
  });

  test("a link in quotes isn't taken for a comment", () => {
    const source = 'x = "//"; y = "went out of a/c XX1 on 1/1/26 to Zed by UPI"';
    expect(copiedRuns(ours, [source])).toHaveLength(1);
  });

  test("7 words are not, however many values stand between them", () => {
    // Real words: went, out, of, a, c, on, to. With the two values between them there are 9.
    expect(copiedRuns(ours, ["went out of a/c XX4521 on 03-12-26 to nobody"])).toEqual([]);
    const [found] = copiedRuns(ours, ["went out of a/c XX4521 on 03-12-26 to Zed by nobody"]);
    expect(found?.length).toBe(8);
  });

  test("7 words without the values are not", () => {
    // went out of a c # on
    expect(copiedRuns(ours, ["went out of a/c XX4521 on time"])).toEqual([]);
  });
});

test("no two Dev families share their wording", () => {
  const messages = build(DEV_FAMILIES, DEV_SEED);
  for (const { id } of DEV_FAMILIES) {
    const [mine, rest] = [
      messages.filter((row) => row.family === id),
      messages.filter((row) => row.family !== id),
    ];
    expect(overlaps(mine, rest)).toEqual([]);
  }
});

test("the list of stock phrases stays short", () => {
  expect(STOCK_PHRASES.length).toBeLessThanOrEqual(20);
});

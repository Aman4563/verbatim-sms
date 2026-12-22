import { expect, test } from "vitest";
import { plainDigits } from "../src/core/digits.ts";

test.each([
  ["०१२३४५६७८९", "0123456789"],
  ["০১২৩৪৫৬৭৮৯", "0123456789"],
  ["٠١٢٣٤٥٦٧٨٩", "0123456789"],
  ["０１２３４５６７８９", "0123456789"],
  ["𝟎𝟏𝟗𝟘𝟙𝟡", "019019"],
  ["रु.१,२०० on 5²", "रु.1,200 on 5²"],
])("%s", (text, plain) => {
  expect(plainDigits(text)).toBe(plain);
});

test("every digit of every script gets its own value", () => {
  for (let code = 0; code <= 0x10ffff; code++) {
    const digit = String.fromCodePoint(code);
    if (/^\p{Nd}$/u.test(digit)) expect(plainDigits(digit)).toMatch(/^[0-9]$/);
  }
});

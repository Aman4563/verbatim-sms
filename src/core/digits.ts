const DIGIT = /^\p{Nd}$/u;

/** Turn the digits of any script into 0 to 9. Devanagari "१२" and Bengali "১২" both become "12". */
export function plainDigits(text: string): string {
  return text.replace(/(?![0-9])\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    // The styled digits used in mathematics are several sets in a row.
    if (code >= 0x1d7ce && code <= 0x1d7ff) return String((code - 0x1d7ce) % 10);
    // Elsewhere a set stands alone, so its first digit is the zero.
    let value = 0;
    while (value < 9 && DIGIT.test(String.fromCodePoint(code - value - 1))) value += 1;
    return String(value);
  });
}

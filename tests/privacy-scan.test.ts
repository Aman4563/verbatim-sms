import { describe, expect, test } from "vitest";
import { decode } from "../scripts/files.ts";
import { type Finding, problemsIn, scanPrivacy } from "../scripts/privacy-scan.ts";

// Values that must be flagged are joined from parts, so that this file passes the scan itself.
const join = (...parts: string[]) => parts.join("");
const patterns = (text: string) => scanPrivacy(text).map((finding: Finding) => finding.pattern);

const MOBILE = join("98765", "43210");
const CARD = join("4111 1111 ", "1111 1111");

describe("privacy scan", () => {
  test.each([
    ["ten digits", MOBILE],
    ["starting with 6", join("61234", "56789")],
    ["country code", `+91 ${MOBILE}`],
    ["country code and a space, without a plus", `91 ${MOBILE}`],
    ["country code without a plus", `91${MOBILE}`],
    ["country code in a link", `https://wa.me/91${MOBILE}?text=hi`],
    ["a word that only ends like a reference", `Xref 91${MOBILE}`],
    ["a reference word further away", `Ref given, call 91${MOBILE}`],
    ["country code and odd gaps", join("+91 9)876", "(54)3210")],
    ["plus after a reference word", `Ref +91${MOBILE}`],
    ["two groups and a short one", join("98765", ".432.10")],
    ["like an IP address, but too large", join("98.765", ".43.210")],
    ["beside a decimal", `850.000 ${join("98765", ".43210")}`],
    ["country code after 00", `0091${MOBILE}`],
    ["dot", join("98765", ".43210")],
    ["brackets", join("(98765", ") 43210")],
    ["country code and brackets", join("+91(98765", ")43210")],
    ["non-breaking space", join("98765", "\u00a043210")],
    ["en dash", join("98765", "\u201343210")],
    ["two spaces", join("98765", "  43210")],
    ["invisible character", join("98765", "\u200b43210")],
    ["Bengali digits", join("৯৮৭৬৫", "৪৩২১০")],
    ["leading zero", `0${MOBILE}`],
    ["a space in the middle", join("98765", " 43210")],
    ["hyphens", join("987-", "654-3210")],
    ["letters beside it", `Tel${MOBILE}or`],
    ["Devanagari digits", join("९८७६५", "४३२१०")],
    ["a sentence end", `Call ${MOBILE}.`],
  ])("a mobile number is flagged: %s", (_, text) => {
    expect(patterns(text)).toEqual(["mobile"]);
  });

  test.each([
    ["plain", join("ravi", "@mail.in")],
    ["tag and subdomain", join("ravi.k+sms", "@post.mail.co.in")],
    ["capitals", join("RAVI", "@MAIL.COM")],
    ["a Hindi name", join("रवि", "@mail.in")],
    ["an encoded @", join("ravi", "%40mail.in")],
    ["a space before @", join("ravi", " @mail.in")],
    ["a domain that only contains example", join("ravi", "@notexample.com")],
  ])("an email is flagged: %s", (_, text) => {
    expect(patterns(text)).toEqual(["email"]);
  });

  test.each([
    ["spaces", CARD],
    ["no spaces", CARD.replaceAll(" ", "")],
    ["hyphens", CARD.replaceAll(" ", "-")],
    ["dots", CARD.replaceAll(" ", ".")],
    ["two spaces", CARD.replaceAll(" ", "  ")],
    ["non-breaking spaces", CARD.replaceAll(" ", "\u00a0")],
    ["15 digits", join("3782", "822463", "10005")],
    ["15 digits in groups", join("3782 ", "822463 ", "10005")],
    ["starting like a mobile number", join("6521 1111 ", "1111 1111")],
  ])("a card number is flagged once: %s", (_, text) => {
    expect(patterns(text)).toEqual(["card"]);
  });

  test.each([
    ["okbank", join("name", "@okbank")],
    ["capitals", join("RAVI.K", "@OKBANK")],
    ["end of a sentence", `Paid to ${join("ravi-1", "@ybl")}.`],
    ["a Hindi name", join("रवि", "@okbank")],
    ["a space before @", join("ravi", " @okbank")],
    ["an encoded @", join("ravi", "%40okbank")],
    ["a two-letter ending", join("ravi", "@pz")],
    ["inside a longer string", `UPI/DR/${join("ravi", "@okbank")}/food`],
    ["a longer invented suffix", join("ravi", "@examplebank2")],
  ])("a payment ID is flagged: %s", (_, text) => {
    expect(patterns(text)).toEqual(["payment-id"]);
  });

  // Our messages use real endings, so only the exact form of their invented IDs may pass.
  const OURS = join("trivenitest4821", "@ybl");
  test.each([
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
  ])("an invented payment ID passes with the ending %s", (ending) => {
    expect(patterns(join("trivenitest4821", "@", ending))).toEqual([]);
  });

  test.each([
    ["in brackets", `(${OURS})`],
    ["at the end of a sentence", `Paid to ${OURS}.`],
    ["inside a longer string", `UPI/DR/606272545891/DMART/${OURS}/order`],
    ["in quotes", `['${OURS}', "${OURS}"]`],
    ["after an escaped line break", `Money sent\\n${OURS}\\nFrom`],
    ["before a comma", `${OURS}, ${OURS}`],
  ])("an invented payment ID passes %s", (_, text) => {
    expect(patterns(text)).toEqual([]);
  });

  test.each([
    ["without test", join("triveni4821", "@ybl")],
    ["without digits", join("trivenitest", "@ybl")],
    ["three digits", join("trivenitest482", "@ybl")],
    ["five digits", join("trivenitest48213", "@ybl")],
    ["no name", join("test4821", "@ybl")],
    ["a dot in the name", join("ravi.kumartest4821", "@ybl")],
    ["a dot before the digits", join("trivenitest.4821", "@ybl")],
    ["a digit in the name", join("ravi9test4821", "@ybl")],
    ["a digit in front", join("9ravitest4821", "@ybl")],
    ["a hyphen in front", join("ravi-kumartest4821", "@ybl")],
    ["a plus in front", join("ravi+kumartest4821", "@ybl")],
    ["Hindi letters in front", join("रविkumartest4821", "@ybl")],
    ["letters after the digits", join("trivenitest4821x", "@ybl")],
    ["capitals", join("TRIVENITEST4821", "@ybl")],
    ["a real ending that isn't listed", join("trivenitest4821", "@okbank")],
    ["another one", join("trivenitest4821", "@icici")],
    ["a listed ending with more after it", join("trivenitest4821", "@yblx")],
    ["a listed ending and a hyphen", join("trivenitest4821", "@ybl-pay")],
    ["a listed ending and an underscore", join("trivenitest4821", "@ybl_pay")],
    ["a listed ending and Hindi letters", join("trivenitest4821", "@yblरवि")],
    ["a listed ending in capitals", join("trivenitest4821", "@YBL")],
    ["a space before @", join("trivenitest4821", " @ybl")],
  ])("a payment ID that is nearly like ours is flagged: %s", (_, text) => {
    expect(patterns(text)).toEqual(["payment-id"]);
  });

  test("one of ours hides nothing beside it", () => {
    expect(patterns(`${OURS} ${join("ravi", "@ybl")}`)).toEqual(["payment-id"]);
    expect(patterns(join("ravi", "@ybl", "/", OURS))).toEqual(["payment-id"]);
    expect(patterns(join(OURS, ".in"))).toEqual(["email"]);
    expect(patterns(`${OURS} ${MOBILE}`)).toEqual(["mobile"]);
  });

  test("a mobile number used as a payment ID is flagged as both", () => {
    expect(patterns(`${MOBILE}${join("@", "ybl")}`).sort()).toEqual(["mobile", "payment-id"]);
  });

  test.each([
    "5xxxxxxxxx",
    "5123456789",
    "+91 51234 56789",
    "swiggy@examplebank",
    "SWIGGY@ExampleBank",
    "1800 000 0000",
    "help@bank.example",
    "help@example.com",
    "Avl Bal Rs.1,23,456.50 on 22-12-2026",
    "UPI Ref 412345678901",
    "UPI Ref 919876543210",
    "Ref No. 919876543210",
    "RRN:919876543210",
    "UTR 919876543210",
    "import x from '@scope/pkg'",
    'import x from "@scope/pkg"',
    "server 74.125.79.104 answered",
    "850.000 1200.000",
    "1234.5678 9012.3456",
    "0.1234567890123456",
    "swiggy%40examplebank",
    "swiggy @examplebank",
    "2023 2024 2025 2026",
    "71.25 84.50 90.75 66.10",
    "| 71.2 | 84.5 | 90.1 | 66.3 |",
    "install @biomejs/biome and @types/node",
    "install @paytm/sdk",
    "a build step @param name",
    "actions/checkout@v7",
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1",
    "actions/setup-node@fccf151e3ba8038c300f83b40c8fd1e94f9c5ce8",
    "@types/node, vitest@5.1.2",
    "https://www.npmjs.com/package/@biomejs/biome",
    "0.9123456789",
  ])("harmless text passes: %s", (text) => {
    expect(patterns(text)).toEqual([]);
  });

  test("digits inside a file hash are not a number", () => {
    expect(patterns(`${"ab".repeat(15)}${MOBILE}${"c".repeat(24)}`)).toEqual([]);
    expect(patterns(`${"ab".repeat(7)}c${MOBILE}${"d".repeat(15)}`)).toEqual([]);
  });

  test("the digest of a container image is no payment ID, but only with a whole hash", () => {
    const image = join("jdk21", "@sha256:");
    expect(patterns(`FROM gradle:9-${image}${"8f".repeat(32)} AS sources`)).toEqual([]);
    expect(patterns(`${image}${"8f".repeat(31)}`)).toEqual(["payment-id"]);
    expect(patterns(join("jdk21", "@sha256"))).toEqual(["payment-id"]);
    // Only the digest itself is skipped, not what stands before it.
    expect(patterns(`${MOBILE}@sha256:${"8f".repeat(32)}`)).toEqual(["mobile"]);
  });

  test("findings give the line and never the value", () => {
    const text = `one\r\ntwo ${MOBILE}\n\n${join("name", "@okbank")} ${CARD}`;
    const found = scanPrivacy(text);
    expect(found).toEqual([
      { pattern: "mobile", line: 2 },
      { pattern: "payment-id", line: 4 },
      { pattern: "card", line: 4 },
    ]);
    expect(JSON.stringify(found)).not.toMatch(/\d{3}|okbank/);
  });
});

describe("the one placeholder in a tool's file", () => {
  const packed = "src/tools/vendor/indian-bank-sms-parser.js";
  const note = `from VPA ${join("name", "@bank")} (UPI`;
  test("passes there, and only there", () => {
    expect(problemsIn({ path: packed, text: note })).toEqual([]);
    for (const path of ["src/tools/vendor/smsledger.js", "src/tools/naive.ts", "README.md"])
      expect(problemsIn({ path, text: note })).toEqual([`${path}:1: payment-id`]);
  });
  test.each([
    `from VPA ${join("asha", "@okbank")} (UPI`,
    `from VPA ${join("my.name", "@bank")} (UPI`,
    `to ${join("name", "@bank")} (UPI`,
    join("name", "@mail.co.in"),
    MOBILE,
  ])("anything else in that file is still found (%#)", (text) => {
    expect(problemsIn({ path: packed, text: `${note}\n${text}` })).toHaveLength(1);
  });
});

describe("the row IDs of the scam messages", () => {
  // Twelve characters of a hash, ten of which happen to be digits.
  const id = join("a", MOBILE, "f");
  const line = `{"id":"${id}","tool":"naive"}`;
  test("pass at the start of a line of their results, and only there", () => {
    for (const path of ["outcomes/scam-text/naive", "messages/scam-text"])
      expect(problemsIn({ path: `results/${path}.jsonl`, text: `${line}\n${line}` })).toEqual([]);
    for (const path of ["results/outcomes/dev/naive.jsonl", "results/report.md", "README.md"])
      expect(problemsIn({ path, text: line })).toEqual([`${path}:1: mobile`]);
  });
  test("a number anywhere else in those files is still found", () => {
    const path = "results/outcomes/scam-text/naive.jsonl";
    for (const text of [`{"id":"${MOBILE}"}`, `{"id":"a1","x":"${id}"}`, ` ${line}`])
      expect(problemsIn({ path, text })).toEqual([`${path}:1: mobile`]);
  });
  test("an ID longer than twelve hex is not taken as one, so a number in it is still found", () => {
    const path = "results/outcomes/scam-text/naive.jsonl";
    // Thirteen hex characters: the exception only covers an ID of exactly twelve.
    const long = `{"id":"${join("a", MOBILE, "ff")}","tool":"naive"}`;
    expect(problemsIn({ path, text: long })).toEqual([`${path}:1: mobile`]);
  });
});

test("of a picture, everything is read but its pixels", () => {
  const part = (name: string, text: string) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(Buffer.byteLength(text));
    return Buffer.concat([size, Buffer.from(name + text), Buffer.alloc(4)]);
  };
  const png = (...parts: Buffer[]) =>
    decode(Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), ...parts]));
  expect(scanPrivacy(png(part("IDAT", MOBILE), part("IEND", "")))).toEqual([]);
  // A note before the pixels, one after them, and something behind the end of the picture.
  expect(patterns(png(part("tEXt", MOBILE), part("IDAT", CARD)))).toEqual(["mobile"]);
  expect(patterns(png(part("IDAT", CARD), part("tEXt", MOBILE)))).toEqual(["mobile"]);
  expect(patterns(png(part("IEND", ""), Buffer.from(` ${MOBILE}`)))).toEqual(["mobile"]);
  // The name alone doesn't make a file a picture.
  expect(patterns(decode(part("IDAT", MOBILE)))).toEqual(["mobile"]);
});

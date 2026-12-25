/**
 * Every kind of table on the page, as whole rows under their headings.
 *
 * The messages and the answers are made up so that no two columns of a table look alike. So a swapped column, a swapped way
 * of reading or a count of something else changes a row here. The expected rows were added up by hand from the groups below,
 * and not taken from the page.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { CopyFile } from "../src/bench/extras.ts";
import type { BenchOutcome } from "../src/bench/outcomes.ts";
import { reportPage } from "../src/bench/page.ts";
import { countAll, summarise, tally } from "../src/bench/report.ts";
import { clusterInterval, intervalRows, pairedInterval } from "../src/core/bootstrap.ts";
import type { Message, Reading } from "../src/core/types.ts";
import { indexed, info, NOTHING, other, PAID, payment } from "./fixtures/bench.ts";
import { type Answer, outcomesOf, resultsOf, statuses } from "./fixtures/results.ts";

/** Which note we count. */
const NOTE = "a note";
const noted = (reading: Reading): Reading => ({ ...reading, note: NOTE });
/** What a tool can make of a payment of Rs 12 from XX3456 to Zebra Lanterns. */
const right = PAID;
const credit: Reading = { ...PAID, direction: "credit" };
const amount: Reading = { ...PAID, amountPaise: 9900 };
const account: Reading = { ...PAID, accountTail: "9999" };
const name: Reading = { ...PAID, counterparty: "Ola" };
/** Wrong, but right for the lenient rule. */
const part: Reading = { ...PAID, counterparty: "Lanterns" };
const nameless: Reading = { ...PAID, counterparty: null };
/** Right in what it offers, which isn't everything. */
const two: Reading = { ...nameless, accountTail: null, offered: ["direction", "amountPaise"] };
const one: Reading = { ...two, amountPaise: null, offered: ["direction"] };
const silent = NOTHING;
const crash: Reading = { ...NOTHING, failed: "crashed" };
const late: Reading = { ...NOTHING, failed: "gave no answer in 2 seconds" };

interface Group {
  n: number;
  message: Partial<Message>;
  /** Nothing was paid. */
  kind?: "otp" | "offer" | "fake-credit";
  /** The payment names nobody. */
  toNobody?: true;
  /** What the odd tool says with the sender as it is, with its second form, and without a sender. */
  odd: [sent: Reading, second: Reading | null, without: Reading];
  /** The other tool reads this group right, unless this says otherwise. */
  top?: Reading;
}
const [AXIS, HDFC, CANARA] = [
  { bank: "Axis Bank" },
  { bank: "HDFC Bank" },
  { bank: "Canara Bank" },
];
const [DCB, UNION] = [{ bank: "DCB Bank" }, { bank: "Union Bank of India" }];
const [HINGLISH, HINDI] = [{ lang: "hinglish" as const }, { lang: "hi" as const }];
const [S, T, BARE] = [{ sender: "VM-AXISBK-S" }, { sender: "VM-AXISBK-T" }, { sender: "AXISBK" }];
/** No word says that it was completed, so a check doubts a right answer. */
const DOUBTFUL = { text: "Rs 12 a/c XX3456 Zebra Lanterns" };

/** 88 messages in English and Hinglish, 71 of them payments, and 15 in Hindi, 10 of them payments. */
const DEV: Group[] = [
  { n: 9, message: { ...AXIS, ...S }, odd: [right, null, right] },
  { n: 2, message: { ...AXIS, ...S, ...DOUBTFUL }, odd: [right, null, silent] },
  { n: 4, message: { ...AXIS, ...T }, odd: [silent, right, right] },
  { n: 3, message: { ...HDFC, ...BARE, ...HINGLISH }, odd: [silent, right, silent] },
  { n: 5, message: { ...CANARA, ...S, ...HINGLISH }, odd: [noted(right), null, amount] },
  { n: 2, message: { ...CANARA, ...S }, odd: [credit, null, credit] },
  { n: 4, message: { ...AXIS, ...T, ...HINGLISH }, odd: [silent, amount, amount] },
  { n: 1, message: { ...DCB, ...S }, odd: [account, null, right], top: silent },
  { n: 3, message: { ...HDFC, ...T }, odd: [name, name, name] },
  { n: 5, message: { ...AXIS, ...S }, odd: [noted(part), null, noted(right)] },
  { n: 6, message: { ...CANARA, ...BARE, ...HINGLISH }, odd: [silent, nameless, silent] },
  { n: 7, message: { ...HDFC, ...S }, toNobody: true, odd: [name, null, nameless] },
  { n: 9, message: { ...UNION, ...S }, odd: [silent, null, noted(right)] },
  { n: 8, message: { ...AXIS, ...BARE, ...HINGLISH }, odd: [two, two, two] },
  { n: 3, message: { ...HDFC, ...T }, odd: [one, one, one] },
  { n: 6, kind: "otp", message: { ...AXIS, ...S }, odd: [silent, null, silent] },
  { n: 2, kind: "otp", message: { ...CANARA, ...S, ...HINGLISH }, odd: [PAID, null, silent] },
  { n: 6, kind: "offer", message: { ...CANARA, ...S }, odd: [silent, null, noted(PAID)] },
  {
    n: 3,
    kind: "fake-credit",
    message: { bank: "Unnamed bank", sender: "+915550000000", ...HINGLISH },
    odd: [PAID, null, silent],
    top: PAID,
  },
  { n: 4, message: { ...AXIS, ...S, ...HINDI }, odd: [right, null, silent] },
  { n: 6, message: { ...UNION, ...S, ...HINDI }, odd: [silent, null, amount], top: silent },
  { n: 4, kind: "otp", message: { ...HDFC, ...S, ...HINDI }, odd: [silent, null, silent] },
  { n: 1, kind: "otp", message: { ...DCB, ...S, ...HINDI }, odd: [silent, null, PAID], top: PAID },
];

/** 30 payments in 6 wordings and 14 other messages, with senders. The failures are here. */
const CORPUS: Group[] = [
  { n: 13, message: BARE, odd: [right, right, right] },
  { n: 2, message: BARE, odd: [silent, right, right] },
  { n: 1, message: BARE, odd: [silent, amount, right] },
  { n: 4, message: BARE, odd: [two, two, one] },
  { n: 3, message: BARE, odd: [right, right, two] },
  { n: 7, message: BARE, odd: [late, late, late] },
  { n: 3, kind: "otp", message: S, odd: [PAID, null, PAID] },
  { n: 5, kind: "otp", message: S, odd: [silent, null, PAID] },
  { n: 4, kind: "otp", message: S, odd: [crash, null, silent] },
  { n: 2, kind: "otp", message: S, odd: [crash, null, crash] },
];
/** 16 payments with a wording each, and 9 other messages, all without a sender. */
const HARD: Group[] = [
  { n: 6, message: { sender: "" }, odd: [right, null, right] },
  { n: 7, message: { sender: "" }, odd: [two, null, two] },
  { n: 3, message: { sender: "" }, odd: [silent, null, silent] },
  { n: 4, kind: "otp", message: { sender: "" }, odd: [PAID, null, PAID] },
  { n: 5, kind: "otp", message: { sender: "" }, odd: [silent, null, silent] },
];

const idOf = (group: number, i: number) => `g${group}-${i}`;
const groupOf = (groups: Group[], { id }: Message) => {
  const group = groups[Number(id.slice(1, id.indexOf("-")))];
  if (group === undefined) throw new Error("no such group");
  return group;
};
const messagesOf = (groups: Group[], rootOf = (g: number, i: number) => `r${g}-${i}`) =>
  groups.flatMap(({ n, kind, message, toNobody }, g) =>
    Array.from({ length: n }, (_, i) => {
      const over = { root: rootOf(g, i), ...message };
      if (kind) return other(idOf(g, i), { kind, ...over });
      const made = payment(idOf(g, i), over);
      return toNobody ? { ...made, gold: { ...made.gold, counterparty: [] } } : made;
    }),
  );
const odd =
  (groups: Group[]): Answer =>
  (message, sender) => {
    const [sent, second, without] = groupOf(groups, message).odd;
    if (sender === null) return without;
    return sender === message.sender ? sent : (second ?? sent);
  };
const top =
  (groups: Group[]): Answer =>
  (message) => {
    const { kind, toNobody, top: own } = groupOf(groups, message);
    return own ?? (kind ? silent : toNobody ? nameless : right);
  };

const known = ["Axis Bank", "HDFC Bank", "Yes Bank"];
const ODD = info("odd", { knownBanks: known, marks: { [NOTE]: "general-rules" } });
const TOP = info("top");
const HOLES = info("holes");
/** Two messages with the same wording, so that wordings aren't messages, and neither are banks. */
const dev = messagesOf(DEV, (g, i) => `r${g}-${i >> 1}`);
const corpus = messagesOf(CORPUS, (g, i) => (g < 6 ? `r${g}` : `r${g}-${i}`));
const hard = messagesOf(HARD);
const all = { dev, "payment-corpus": corpus, "paisaparse-hard": hard };
const groupsOf = { dev: DEV, "payment-corpus": CORPUS, "paisaparse-hard": HARD };
const setOf = ({ split }: Message) => groupsOf[split as keyof typeof groupsOf];

const results = resultsOf(all, [
  [ODD, (message, sender) => odd(setOf(message))(message, sender)],
  [TOP, (message, sender) => top(setOf(message))(message, sender)],
  [HOLES, (message, sender) => top(setOf(message))(message, sender)],
]);
const corpusSet = results.sets["payment-corpus"];
const devSet = results.sets.dev;
if (corpusSet === undefined || devSet === undefined) throw new Error("no sets");
// Five payments that nobody asked the third tool about.
devSet.outcomes.holes = (devSet.outcomes.holes ?? []).filter(({ id }) => !/^g0-[0-4]$/.test(id));
// Of the 7 late messages, 5 had their one more try. 3 of them were late again, and 2 were read then.
const again = outcomesOf(
  corpus.filter(({ id }) => /^g5-[0-4]$/.test(id)).map((message) => ({ ...message })),
  ODD,
  ({ id }) => (/^g5-[0-2]$/.test(id) ? late : silent),
  { again: true },
);
corpusSet.outcomes.odd = [...(corpusSet.outcomes.odd ?? []), ...again];
corpusSet.index = corpusSet.index.map((item, i) =>
  i < 21 ? { ...item, informedBy: ["odd"] } : item,
);
/** By the publisher's labels, other messages are right: with the sender 25 of them, and without it 10. */
const published = (outcomes: BenchOutcome[] = []) =>
  outcomes.map((outcome): BenchOutcome => {
    const at = corpus.findIndex(({ id }) => id === outcome.id);
    const isRight = at < (outcome.withSender ? 25 : 10);
    const direction = isRight ? "right" : "wrong";
    return { ...outcome, label: "published", right: isRight, fields: { direction } };
  });
for (const id of ["odd", "top", "holes"]) {
  const own = corpusSet.outcomes[id] ?? [];
  corpusSet.outcomes[id] = [...own, ...published(own)];
}
const about = results.manifest.sets["payment-corpus"];
if (about) about.labels = ["guide", "published"];

const page = reportPage(summarise(results), results.statuses);
/** The table under a title: its headings, and the rows that start with one of these cells. */
const table = (title: string, ...tools: string[]): string[][] => {
  const parts = page.split("\n\n");
  const at = parts.findIndex((text) => text.startsWith(`**${title}`));
  if (at < 0) throw new Error(`no table is called "${title}"`);
  const rows = (parts[at + 1] ?? "").split("\n").map((line) =>
    line
      .split("|")
      .slice(1, -1)
      .map((cell) => cell.trim()),
  );
  const [head = [], , ...body] = rows;
  return [head, ...body.filter(([tool = ""]) => tools.length === 0 || tools.includes(tool))];
};
/** Pairs of columns that nobody could tell apart if they were swapped, but for their headings. */
const alike = ([head = [], ...rows]: string[][]) =>
  head.flatMap((a, i) =>
    head.flatMap((b, j) =>
      i > 0 && i < j && rows.every((row) => row[i] === row[j]) ? [`${a} = ${b}`] : [],
    ),
  );
const ends = ({ low, high }: { low: number; high: number }, unit = "%") =>
  `${(100 * low).toFixed(1)} to ${(100 * high).toFixed(1)}${unit}`;
/** The interval of the core for some messages, from the groups that are right. */
const interval = (list: Message[], groups: number[], by: "root" | "bank" = "root") => {
  const value = ({ id }: Message) => Number(groups.includes(Number(id.slice(1, id.indexOf("-")))));
  return ends(
    clusterInterval(
      intervalRows(
        list.map((message) => ({ message, value: value(message) })),
        by,
      ),
    ),
  );
};

const main = dev.filter(({ lang }) => lang !== "hi");
/** With the sender the odd tool reads 23 payments (9 + 2 + 4 + 3 + 5) and 12 other messages (6 + 6) right. */
const RIGHT = [0, 1, 2, 3, 4, 15, 17];
/** Without it 35 payments (9 + 4 + 1 + 5 + 7 + 9) and 11 other messages (6 + 2 + 3). */
const RIGHT_BARE = [0, 2, 7, 9, 11, 12, 15, 16, 18];
const BOTH = "Public messages, English and Hinglish";

describe("our own messages", () => {
  test("all four fields: every tool at its place, and silence at its own", () => {
    const own = table(`${BOTH}: all four fields right, 88 messages, 71 of them payments`);
    // The other tool misses one payment (group 7) and is taken in by 3 fake credits.
    const topGroups = DEV.flatMap((_, g) => (g === 7 || g === 18 ? [] : [g]));
    expect(own).toEqual([
      [
        "Tool",
        "All messages, with the sender",
        "Payments alone, with the sender",
        "95% by wording, all messages",
        "95% by bank, all messages",
        "All messages, without the sender",
        "95% by wording, without the sender",
      ],
      [
        "Tool top",
        "95.5% (84 of 88)",
        "98.6% (70 of 71)",
        interval(main, topGroups),
        interval(main, topGroups, "bank"),
        "95.5% (84 of 88)",
        interval(main, topGroups),
      ],
      [
        "Tool odd",
        "39.8% (35 of 88) †",
        "32.4% (23 of 71) †",
        interval(main, RIGHT),
        interval(main, RIGHT, "bank"),
        "52.3% (46 of 88) †",
        interval(main, RIGHT_BARE),
      ],
      [
        '"No payment" to everything',
        "19.3% (17 of 88)",
        "0.0% (0 of 71)",
        "–",
        "–",
        "19.3% (17 of 88)",
        "–",
      ],
      ["Tool holes", "79 of 88, 5 missing", "–", "–", "–", "79 of 88, 5 missing", "–"],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("payments and other messages apart", () => {
    const own = table(`${BOTH}: payments and other messages apart, with the sender`, "Tool odd");
    // It says "paid" for all payments but the 9 of group 12, and for 5 other messages: 62 + 5.
    expect(own).toEqual([
      [
        "Tool",
        "Payments right in all four fields",
        "Other messages right",
        "Read as a payment",
        "Of these, right in all four fields",
      ],
      ["Tool odd", "32.4% (23 of 71) †", "70.6% (12 of 17)", "67 of 88", "34.3% (23 of 67) †"],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("looser rules", () => {
    const own = table(`${BOTH}: the same with looser rules, with the sender`, "Tool odd");
    // Only the name is wrong, missing or made up in 3 + 5 + 6 + 7 = 21 payments, and too short in 5 of them.
    // Group 13 and 14, 11 payments, are right in what they offer.
    expect(own).toEqual([
      [
        "Tool",
        "All four fields",
        "Counterparty left out",
        "Lenient counterparty",
        "Right on what it offers",
        "Payments right on what it offers",
        "Fields not offered, in payments",
      ],
      [
        "Tool odd",
        "39.8% (35 of 88) †",
        "63.6% (56 of 88)",
        "45.5% (40 of 88)",
        "52.3% (46 of 88)",
        "47.9% (34 of 71)",
        "amount in 3 of 71, account in 11 of 71, counterparty in 11 of 71",
      ],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("each field", () => {
    const own = table(`${BOTH}: each field, with the sender`, "Tool odd");
    expect(own).toEqual([
      [
        "Tool",
        "Field",
        "Right, where offered",
        "Wrong",
        "Left out",
        "Invented",
        "Not offered",
        "Messages without an outcome",
      ],
      // 71 payments less 9 silent and 2 credits, and 12 other messages.
      ["Tool odd", "direction", "81.8% (72 of 88)", "2", "9", "5", "0", "0"],
      ["Tool odd", "amount", "80.9% (55 of 68)", "4", "9", "0", "3", "0"],
      ["Tool odd", "account", "83.3% (50 of 60)", "1", "9", "0", "11", "0"],
      // Wrong in groups 8 and 9, left out in 10 and 12, and made up in 11.
      ["Tool odd", "counterparty", "50.0% (30 of 60)", "8", "15", "7", "11", "0"],
    ]);
    expect(alike(own)).toEqual([]);
    const [, ...holes] = table(`${BOTH}: each field, with the sender`, "Tool holes");
    expect(holes).toEqual([
      ["Tool holes", "direction", "79 of 83", "0", "1", "3", "0", "5"],
      ["Tool holes", "amount", "65 of 66", "0", "1", "0", "0", "5"],
      ["Tool holes", "account", "65 of 66", "0", "1", "0", "0", "5"],
      ["Tool holes", "counterparty", "65 of 66", "0", "1", "0", "0", "5"],
    ]);
  });

  test("the difference to the highest", () => {
    const rows = (isRight: (group: number) => boolean) =>
      intervalRows(
        main.map((message) => ({
          message,
          value: Number(isRight(Number(message.id.slice(1, message.id.indexOf("-"))))),
        })),
        "root",
      );
    const paired = pairedInterval(
      rows((g) => RIGHT.includes(g)),
      rows((g) => g !== 7 && g !== 18),
    );
    const own = table(`${BOTH}: each tool against Tool top, the highest with all four fields`);
    expect(own).toEqual([
      ["Tool", "Difference", "95% by wording", "In words"],
      // 35 less 84, of 88.
      [
        "Tool odd",
        "-55.7 points",
        ends(paired, " points"),
        "lower, but it doesn't offer all four fields",
      ],
      ["Tool holes", "–", "–", "5 outcomes missing"],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("Hindi, where there are too few wordings for an interval", () => {
    const own = table(
      "Public messages, Hindi: all four fields right, 15 messages, 10 of them payments",
    );
    expect(own).toEqual([
      [
        "Tool",
        "All messages, with the sender",
        "Payments alone, with the sender",
        "All messages, without the sender",
      ],
      ["Tool odd", "60.0% (9 of 15)", "40.0% (4 of 10)", "26.7% (4 of 15)"],
      ["Tool top", "53.3% (8 of 15)", "40.0% (4 of 10)", "53.3% (8 of 15)"],
      ["Tool holes", "53.3% (8 of 15)", "40.0% (4 of 10)", "53.3% (8 of 15)"],
      ['"No payment" to everything', "33.3% (5 of 15)", "0.0% (0 of 10)", "33.3% (5 of 15)"],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("by language", () => {
    const own = table(
      "Public messages, by language: all four fields right, with the sender",
      "Tool odd",
    );
    // English: 9 + 2 + 4 payments and 12 others, of 57. Hinglish: 3 + 5 payments, of 31.
    expect(own).toEqual([
      ["Tool", "English", "Hinglish", "Hindi", "All"],
      [
        "Tool odd",
        "47.4% (27 of 57) †",
        "25.8% (8 of 31) †",
        "60.0% (9 of 15)",
        "42.7% (44 of 103) †",
      ],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("by kind: with the sender and without it", () => {
    const own = table(
      "Public messages: messages without a payment that were read as one, with / without the sender",
    );
    expect(own).toEqual([
      ["Kind", "Messages", "Tool odd", "Tool top", "Tool holes"],
      ["otp", "13", "2 / 1", "1 / 1", "1 / 1"],
      ["offer", "6", "0 / 6", "0 / 0", "0 / 0"],
      ["fake-credit", "3", "3 / 0", "3 / 3", "3 / 3"],
    ]);
  });

  test("banks that it knows, and all others", () => {
    const own = table("Public messages: banks that a tool knows by their sender, and all others");
    // Known are Axis Bank and HDFC Bank: 52 payments, 18 + 4 of them right with the sender, and 9 + 4 + 5 + 7 without it.
    // Of all other banks there are 29: 5 right with the sender, and 1 + 9 without it.
    expect(own).toEqual([
      [
        "Tool",
        "Banks in these messages",
        "Payments right, with the sender",
        "Payments right, without it",
        "Other messages right, with the sender",
        "Other messages right, without it",
      ],
      [
        "Tool odd",
        "2 of the 3 that it knows",
        "42.3% (22 of 52) †",
        "48.1% (25 of 52) †",
        "100.0% (10 of 10)",
        "100.0% (10 of 10)",
      ],
      [
        "Tool odd",
        "3 others",
        "17.2% (5 of 29)",
        "34.5% (10 of 29)",
        "77.8% (7 of 9)",
        "22.2% (2 of 9)",
      ],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("senders in a second form", () => {
    const own = table("Public messages: senders tried in a second form", "Tool odd");
    // -T in groups 2, 6, 8 and 14: 4 + 4 + 3 + 3. The second form gives more in 2 and 6, and all of it in 2.
    // A name alone in groups 3, 10 and 13: 3 + 6 + 8. It gives more in 3 and 10, and all of it in 3.
    expect(own).toEqual([
      [
        "Tool",
        "-S for -T: tried",
        "-S for -T: result changed",
        "-S for -T: made right",
        "VM-NAME-S for a name: tried",
        "VM-NAME-S for a name: result changed",
        "VM-NAME-S for a name: made right",
      ],
      ["Tool odd", "14", "8", "4", "17", "9", "3"],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("what the code checks say", () => {
    const own = table(
      "Public messages: what the code checks say, with / without the sender",
      "Tool odd",
    );
    // With: wrong are groups 5 to 9 and 11 (22) and 5 other messages. Nobody doubts the 2 credits and the 5 short names.
    // Right are 27 payments, and 6 + 8 + 3 that leave something out. The two doubtful texts are doubted.
    // Without: wrong are groups 4, 5, 6, 8 and 20 (20) and 7 other messages. Right are 35 payments and 8 + 3.
    expect(own).toEqual([
      ["Tool", "Wrong answers doubted", "Right answers doubted"],
      ["Tool odd", "20 of 27 / 25 of 27", "2 of 44 / 0 of 46"],
    ]);
  });

  test("answers that carry a note", () => {
    const own = table("Public messages: answers that carry a note", "Tool odd");
    // With the sender groups 4 and 9, and only the first is right. Without it 9, 12 and 17, and the last is an offer.
    expect(own).toEqual([
      ["Tool", "Note", "With the sender", "Without it"],
      [
        "Tool odd",
        "read with its general rules, which its author marks with low confidence",
        "10, 5 right",
        "20, 14 right",
      ],
    ]);
  });

  test("the senders as they are, and the better of two forms", () => {
    const own = table("What each tool reads of our messages in English and Hinglish", "Tool odd");
    // The second form made groups 2 and 3 right: 7 of the 35.
    expect(own).toEqual([
      ["Tool", "Senders as they are", "The better of two forms", "Right only in the second form"],
      ["Tool odd", "31.8% (28 of 88) †", "39.8% (35 of 88) †", "7"],
    ]);
    expect(alike(own)).toEqual([]);
  });
});

describe("messages by other people", () => {
  test("with a sender, too few wordings, changed labels, and examples that informed them", () => {
    const own = table("`payment-corpus`**", "Tool odd");
    // With the sender 13 + 2 + 3 payments are right. Without it 13 + 2 + 1.
    expect(own).toEqual([
      [
        "Tool",
        "Payments right, with the sender",
        "Read as a payment although nothing was paid, with the sender",
        "All messages right by the published labels, with the sender",
        "Fields not offered, in payments, with the sender",
        "Payments right, without it",
        "Read as a payment although nothing was paid, without it",
        "All messages right by the published labels, without it",
        "Fields not offered, in payments, without it",
        "Messages that its own examples informed",
      ],
      [
        "Tool odd",
        "18 of 30",
        "3 of 14",
        "25 of 44",
        "account in 4 of 30, counterparty in 4 of 30",
        "16 of 30",
        "8 of 14",
        "10 of 44",
        "amount in 4 of 30, account in 7 of 30, counterparty in 7 of 30",
        "21",
      ],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("without a sender, with an interval", () => {
    const own = table("`paisaparse-hard`**", "Tool odd");
    expect(own).toEqual([
      [
        "Tool",
        "Payments right",
        "95% by wording",
        "Read as a payment although nothing was paid",
        "Fields not offered, in payments",
      ],
      [
        "Tool odd",
        "37.5% (6 of 16)",
        interval(
          hard.filter(({ gold }) => gold.direction !== "none"),
          [0],
        ),
        "4 of 9",
        "account in 7 of 16, counterparty in 7 of 16",
      ],
    ]);
    expect(alike(own)).toEqual([]);
  });

  test("messages without an answer", () => {
    const own = table("`payment-corpus`: messages without an answer", "Tool odd");
    // Late are 7 messages: 5 were read once more, and 3 of them were late again. It crashed on 6 messages with the
    // sender, and on 2 without it.
    expect(own).toEqual([
      [
        "Tool",
        "Failed by the 2 seconds",
        "Read once more",
        "Late again",
        "Not yet read again",
        "Other failures, with / without the sender",
      ],
      ["Tool odd", "7", "5", "3", "2", "6 / 2"],
    ]);
    expect(alike(own)).toEqual([]);
  });
});

describe("sentences, and what no table row shows", () => {
  const checked = statuses({ state: "checked" });
  const sentences = (text: string) => text.slice(text.indexOf("## Is a model"));
  test("the verdict and the senders in -T, with their numbers", () => {
    const some = resultsOf({ dev }, [[ODD, (m, s) => odd(DEV)(m, s)]], { statuses: checked });
    const text = sentences(reportPage(summarise(some, []), some.statuses));
    expect(text).toContain("Tool odd reads 35 of 88 messages right (39.8%), and 92% needs 81.");
    expect(text).toContain("With the senders as they are it reads 28 right (31.8%).");
    expect(text).toContain("Of these 88 messages, 14 have a sender that ends in -T,");
  });
  test("the answer without our copy counts the better of two forms", () => {
    const file: CopyFile = JSON.parse(readFileSync("data/shrunk-model.json", "utf8"));
    const some = resultsOf(
      { dev },
      [
        [info("altslate-shrunk", { label: "The copy" }), (m) => top(DEV)(m, null)],
        [ODD, (m, s) => odd(DEV)(m, s)],
      ],
      { statuses: checked },
    );
    const text = sentences(
      reportPage(summarise(some, []), checked, { copy: { ...file, accepted: false } }),
    );
    expect(text).toContain("Without it, Tool odd would be the highest with 35 of 88 (39.8%)");
  });
  test("a failure isn't read as a payment", () => {
    const list = [payment("a"), payment("b"), payment("c")];
    const outcomes = outcomesOf(list, info("x"), ({ id }) => (id === "a" ? crash : PAID));
    const items = countAll(list.map(indexed), outcomes, { label: "guide", withSender: true });
    expect(tally("dev", items, false)).toMatchObject({
      readAsPayment: 2,
      failures: { crashed: 1 },
    });
  });
  test("every row has as many cells as its heading, in a set without payments too", () => {
    const scam = messagesOf([
      { n: 4, kind: "otp", message: { sender: "" }, odd: [PAID, null, PAID] },
    ]);
    const some = resultsOf({ dev, "scam-text": scam }, [
      [TOP, (m) => (m.split === "dev" ? top(DEV)(m, null) : PAID)],
    ]);
    const text = reportPage(summarise(some), some.statuses);
    const tables = text.split("\n\n").filter((part) => part.startsWith("| "));
    expect(tables.length).toBeGreaterThan(10);
    for (const part of tables)
      expect(new Set(part.split("\n").map((line) => line.split("|").length)).size, part).toBe(1);
    expect(text).toMatch(/\| Tool top +\| 4 of 4 +\|\n/);
  });
  test("no short answer while messages wait for their second try", () => {
    const some = resultsOf({ dev }, [[TOP, (m) => top(DEV)(m, null)]]);
    const summary = summarise(some);
    const own = summary.sets.dev?.groups.all?.tools.top?.parts["en-hinglish"]?.withSender;
    if (own === undefined) throw new Error("no such result");
    expect(reportPage(summary, some.statuses)).toContain("**In short,**");
    own.waiting = 1;
    expect(reportPage(summary, some.statuses)).not.toContain("**In short,**");
  });
});

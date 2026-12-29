/** Writes the report as a page. Every table goes through `table`, which can't be called without a line on the labels. */
import lock from "../../data/sources.lock.json" with { type: "json" };
import type { Status } from "../check/status.ts";
import { FIELDS, type Field } from "../core/types.ts";
import { FEWEST_PAYMENT_ROOTS } from "../external/load.ts";
import { copyPart, type Extras, megabytes, modelBytes, ranOn, speedPart } from "./extras.ts";
import { canDecide, LIMIT_PERCENT, PLANNED_SMALL_MODELS, reaches } from "./gate.ts";
import {
  type BothTallies,
  type Ends,
  type GroupResult,
  MAIN_PART,
  type SetResult,
  type Statuses,
  type Summary,
  type Tally,
  UNLIKE_PUBLIC,
} from "./report.ts";
import { CLOSED, OPEN_SETS } from "./sets.ts";
import type { ToolInfo } from "./tools.ts";
import { otherWay, whyLow } from "./why.ts";

const FIELD_NAMES: Record<Field, string> = {
  direction: "direction",
  amountPaise: "amount",
  accountTail: "account",
  counterparty: "counterparty",
};
/** The tools whose adapter had a mistake that was corrected after the first results. docs/method.md says which. */
export const CORRECTED: ReadonlySet<string> = new Set(["altslate", "altslate-shrunk", "indicfin"]);
const COPY = "altslate-shrunk";
const DOZEN_LINES = "naive";
const GENERAL_RULES = "general-rules";
const MARK_NAMES: Record<string, string> = {
  "repository-only": "read with a template that its npm package leaves out",
  [GENERAL_RULES]: "read with its general rules, which its author marks with low confidence",
};
/** They have general rules as well. Their adapters don't pass on yet which answers come from them. */
const UNMARKED_GENERAL_RULES = ["indian-bank", "pennywise"];

/** Who has checked the labels of the public messages. The words change only with the answers of a person. */
export function devLabels(status: Status): string {
  const { state, checked, total, corrected, dropped, seededCaught, seededTotal } = status;
  if (state === "generated") {
    return "Labels: written by AI and checked by AI, not by a person.";
  }
  if (state === "partly") {
    return `Labels: written by AI and checked by AI. A person has looked at ${checked} of ${total}, which isn't enough to call them checked.`;
  }
  const repeat = status.repeated ? " Some blocks were asked twice." : "";
  return `Labels: written by AI. A person has looked at all ${total}, corrected ${corrected} and left out ${dropped}. Of the wrong amounts and accounts planted to test their attention, ${seededCaught} of ${seededTotal} were noticed in the first round.${repeat} No wrong name or direction was planted.`;
}
/** The same as the first words that a reader sees, for as long as it's so. */
function warningOf({ state, checked, total }: Status): string[] {
  if (state === "checked") return [];
  const who =
    state === "partly"
      ? `A person has checked only ${checked} of the ${total} labels of our own messages yet.`
      : "No person has checked the labels of our own messages yet.";
  return [`**${who}** So every score on them may still change.`];
}
export const OUTSIDE_LABELS =
  "Labels: the publisher's. AI, not a person, compared them with our guide, for some sets only in part.";
export const CLOSED_LABELS =
  "Labels: written by AI. Further AI readers checked four of every five, and no person did.";

const percent = (share: number, digits = 1) => `${(100 * share).toFixed(digits)}%`;
const range = (ends: Ends | null, unit = "%") =>
  ends === null
    ? "–"
    : `${(100 * ends.low).toFixed(1)} to ${(100 * ends.high).toFixed(1)}${unit === "%" ? "%" : ` ${unit}`}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "A", "A and B" or "A, B and C". */
const joined = (list: string[]) =>
  list.length < 2 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;

/** A count with its share. Without all outcomes there is no share, because it would be one of fewer messages. */
function counted(n: number, tally: Pick<Tally, "missing" | "waiting">, of: number): string {
  if (of === 0) return "–";
  const gap = tally.missing.length;
  if (gap >= of) return `no outcomes for ${of}`;
  if (gap > 0) return `${n} of ${of}, ${gap} missing`;
  const open = tally.waiting === 0 ? "" : `, ${tally.waiting} to be read again`;
  return `${percent(n / of)} (${n} of ${of})${open}`;
}

/** The label of a tool with a link to its author's page. The label may say more than the name, such as which version. */
function linked(label: string): string {
  const source = lock.sources.find(({ name }) => label.startsWith(name));
  return source === undefined ? label : `[${label}](${source.url})`;
}

/** Marks a share for all four fields that the tool can't reach in full, because it doesn't offer them all. */
const INCOMPLETE = "†";
const marked = (share: string, { notOffered }: Tally): string =>
  share !== "–" && Object.keys(notOffered).length > 0 ? `${share} ${INCOMPLETE}` : share;
const allFour = (tally: Tally): string =>
  marked(counted(tally.right, tally, tally.messages), tally);
/** What the mark means, under a table that has one. */
const markNote = (rows: string[][]): string[] =>
  rows.some((row) => row.some((cell) => cell.endsWith(INCOMPLETE)))
    ? [
        `${INCOMPLETE} The tool never offers one of the four fields, or not for every payment, and no such payment can be right here.`,
      ]
    : [];

/** The payments that are right in all four fields. Which of the missing outcomes are payments isn't counted. */
const paymentsRight = (tally: Tally, of = tally.payments): string =>
  tally.missing.length > 0 ? "–" : marked(counted(tally.paymentsRight, tally, of), tally);
/** The messages without a payment that are right. */
const othersRight = (tally: Tally): string =>
  tally.missing.length > 0
    ? "–"
    : counted(tally.right - tally.paymentsRight, tally, tally.messages - tally.payments);

/** Counts alone, for sets that are too small for a share to mean much. */
function countOnly(n: number, tally: Pick<Tally, "missing">, of: number): string {
  if (of === 0) return "–";
  const gap = tally.missing.length;
  if (gap >= of) return `no outcomes for ${of}`;
  return gap > 0 ? `${n} of ${of}, ${gap} missing` : `${n} of ${of}`;
}

/** Which fields a tool didn't offer, and for how many payments. */
function gaps({ missing, notOffered, payments }: Tally): string {
  if (missing.length > 0) return "–";
  const fields = FIELDS.flatMap((field) => {
    const n = notOffered[field];
    return n === undefined ? [] : [`${FIELD_NAMES[field]} in ${n} of ${payments}`];
  });
  return fields.length === 0 ? "None" : fields.join(", ");
}

function tableText(rows: string[][]): string {
  const widths = (rows[0] ?? []).map((_, i) =>
    Math.max(3, ...rows.map((row) => row[i]?.length ?? 0)),
  );
  const line = (cells: string[]) =>
    `| ${cells.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join(" | ")} |`;
  const [head = [], ...body] = rows;
  return [line(head), line(widths.map((width) => "-".repeat(width))), ...body.map(line)].join("\n");
}

/** One sentence on the tools whose code isn't the one any more that they were measured with, or none. */
export function changedSince(tools: readonly ToolInfo[], code: Extras["code"] = {}): string[] {
  const changed = tools.filter(({ id }) => code[id]?.hasChanged).map(({ label }) => label);
  if (changed.length === 0) return [];
  if (changed.length === 1) {
    return [
      `The code for ${changed[0]} has changed since it was measured, so its figures may be different now.`,
    ];
  }
  const [which, names] =
    changed.length === tools.length ? ["all", ""] : ["these", `: ${changed.join("; ")}`];
  return [
    `The code for ${which} tools has changed since they were measured, so their figures may be different now${names}.`,
  ];
}

export class Page {
  readonly parts: string[] = [];
  readonly #underTables: readonly string[];
  /** What it says under every table, after the line on the labels. */
  constructor(...underTables: string[]) {
    this.#underTables = underTables;
  }
  text(...paragraphs: string[]): void {
    this.parts.push(...paragraphs);
  }
  table(title: string, labels: string, rows: string[][], ...notes: string[]): void {
    this.parts.push(`**${title}**`, tableText(rows), `_${labels}_`, ...this.#underTables, ...notes);
  }
  toString(): string {
    return `${this.parts.join("\n\n")}\n`;
  }
}

/** Some messages of our own set, as tables show them: which part, how it is called and who checked its labels. */
interface Part {
  tools: ToolInfo[];
  group: GroupResult;
  part: string;
  name: string;
  labels: string;
}

/** The tools of a part, the highest first. One with outcomes missing has no place in that order and comes last. */
function ranked({ tools, group, part }: Part): { tool: ToolInfo; both: BothTallies }[] {
  const place = ({ withSender: { missing, right } }: BothTallies) =>
    missing.length > 0 ? -1 : right;
  return tools
    .flatMap((tool) => {
      const both = group.tools[tool.id]?.parts[part];
      return both === undefined ? [] : [{ tool, both }];
    })
    .sort((a, b) => place(b.both) - place(a.both));
}

/** What everybody gets who never reports a payment. It stands in the main table like a tool. */
const NO_PAYMENT = '"No payment" to everything';

/** What the words in the first table mean. */
const termsOf = (someMissing: boolean): string =>
  [
    "- **Right** means that direction, amount, account and counterparty are all right. If nothing was paid, only the direction counts. [All rules](../docs/LABEL_GUIDE.md).",
    "- **95% by wording** is an interval for chance: it shows how much the share depends on which wordings happen to be among the messages. Messages that say the same count as one. **By bank** does the same with banks.",
    "- **A message that a tool can't read counts as no payment.** So does one from a sender that it refuses.",
    `- **${NO_PAYMENT}** is no tool. It shows what anybody gets who never reports a payment.`,
    ...(someMissing
      ? [
          "- **Where outcomes are missing**, the table says how many. Such a tool gets no share and no interval.",
        ]
      : []),
  ].join("\n");

function mainTable(page: Page, own: Part, ...notes: string[]): void {
  const listed = ranked(own);
  const { messages = 0, payments = 0 } = listed[0]?.both.withSender ?? {};
  const rest = messages - payments;
  const isShort = listed.every(({ both }) => both.withSender.byRoot === null);
  const whole = { missing: [], waiting: 0 };
  const silent = [
    NO_PAYMENT,
    counted(rest, whole, messages),
    counted(0, whole, payments),
    ...(isShort ? [] : ["–", "–"]),
    counted(rest, whole, messages),
    ...(isShort ? [] : ["–"]),
  ];
  const rows = listed.map(({ tool, both: { withSender, withoutSender } }) => [
    tool.label,
    allFour(withSender),
    paymentsRight(withSender),
    ...(isShort ? [] : [range(withSender.byRoot), range(withSender.byBank)]),
    allFour(withoutSender),
    ...(isShort ? [] : [range(withoutSender.byRoot)]),
  ]);
  // Before the tools that do no better.
  const above = listed.filter(
    ({ both: { withSender } }) => withSender.missing.length === 0 && withSender.right > rest,
  ).length;
  page.table(
    `${own.name}: all four fields right, ${messages} messages, ${payments} of them payments`,
    own.labels,
    [
      [
        "Tool",
        "All messages, with the sender",
        "Payments alone, with the sender",
        ...(isShort ? [] : ["95% by wording, all messages", "95% by bank, all messages"]),
        "All messages, without the sender",
        ...(isShort ? [] : ["95% by wording, without the sender"]),
      ],
      ...rows.toSpliced(above, 0, silent),
    ],
    ...markNote(rows),
    ...notes,
    ...(isShort
      ? [
          `Counts and shares only: a tool with outcomes missing gets no interval, and neither do payments with fewer than ${FEWEST_PAYMENT_ROOTS} independent wordings.`,
        ]
      : []),
  );
}

function apartTable(page: Page, own: Part): void {
  const rows = ranked(own).map(({ tool, both: { withSender: tally } }) => [
    tool.label,
    paymentsRight(tally),
    othersRight(tally),
    tally.missing.length > 0 ? "–" : countOnly(tally.readAsPayment, tally, tally.messages),
    paymentsRight(tally, tally.readAsPayment),
  ]);
  page.table(
    `${own.name}: payments and other messages apart, with the sender`,
    own.labels,
    [
      [
        "Tool",
        "Payments right in all four fields",
        "Other messages right",
        "Read as a payment",
        "Of these, right in all four fields",
      ],
      ...rows,
    ],
    "A tool that answers only when it is sure should do well in the last column, and pays for it in the first.",
    ...markNote(rows),
  );
}

function looserTable(page: Page, own: Part): void {
  const rows = ranked(own).map(({ tool, both: { withSender: tally } }) => [
    tool.label,
    allFour(tally),
    counted(tally.withoutCounterparty, tally, tally.messages),
    counted(tally.lenientCounterparty, tally, tally.messages),
    counted(tally.rightOnOffered, tally, tally.messages),
    tally.missing.length > 0 ? "–" : counted(tally.paymentsRightOnOffered, tally, tally.payments),
    gaps(tally),
  ]);
  page.table(
    `${own.name}: the same with looser rules, with the sender`,
    own.labels,
    [
      [
        "Tool",
        "All four fields",
        "Counterparty left out",
        "Lenient counterparty",
        "Right on what it offers",
        "Payments right on what it offers",
        "Fields not offered, in payments",
      ],
      ...rows,
    ],
    "**Lenient counterparty** also takes a name that contains the right one, or a part of it. **Right on what it offers** leaves out the fields that a tool doesn't offer.",
    ...markNote(rows),
  );
}

function fieldTable(page: Page, { tools, group, part, name, labels }: Part): void {
  const rows = tools.flatMap(({ id, label }) =>
    FIELDS.flatMap((field) => {
      const own = group.tools[id]?.parts[part]?.withSender;
      const results = own?.fields[field];
      if (own === undefined || results === undefined) return [];
      const { right, wrong, missing, invented, "not-offered": gap } = results;
      const offered = right + wrong + missing + invented;
      return [
        [
          label,
          FIELD_NAMES[field],
          offered === 0
            ? "not offered"
            : own.missing.length > 0
              ? `${right} of ${offered}`
              : counted(right, own, offered),
          String(wrong),
          String(missing),
          String(invented),
          String(gap),
          own.missing.length === 0 ? "0" : String(own.missing.length),
        ],
      ];
    }),
  );
  page.table(
    `${name}: each field, with the sender`,
    labels,
    [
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
      ...rows,
    ],
    "The direction is counted over all messages, and the other fields over payments. If a payment names no account or no counterparty, it is right to leave that out. So even a tool that says nothing gets some of these fields right.",
  );
}

function differenceTable(page: Page, { tools, group, name, labels }: Part): void {
  const { differences, perfect } = group;
  if (perfect !== null) {
    page.text(
      `Even a tool that read every one of these messages right would get an interval of ${range(perfect)}.`,
    );
  }
  if (differences === null) {
    page.text("There is no comparison between the tools here: too few of them are complete.");
    return;
  }
  const label = (id: string) => tools.find((tool) => tool.id === id)?.label ?? id;
  const rows = Object.entries(differences.tools).map(([id, one]) =>
    "missing" in one
      ? [label(id), "–", "–", `${plural(one.missing, "outcome")} missing`]
      : [
          label(id),
          `${(100 * one.difference).toFixed(1)} points`,
          range(one.interval, "points"),
          (one.clear ? (one.difference < 0 ? "lower" : "higher") : "no clear difference") +
            (one.complete ? "" : ", but it doesn't offer all four fields"),
        ],
  );
  page.table(
    `${name}: each tool against ${label(differences.leader)}, the highest with all four fields`,
    labels,
    [["Tool", "Difference", "95% by wording", "In words"], ...rows],
    "If the interval includes 0, there is no clear difference.",
  );
}

function kindTable(page: Page, { tools, group, name, labels }: Part): void {
  const kinds = Object.entries(group.tools[tools[0]?.id ?? ""]?.falseByKind ?? {});
  if (kinds.length === 0) return;
  const cell = (id: string, kind: string) => {
    const own = group.tools[id]?.falseByKind?.[kind];
    // A dash where this kind has no outcomes either way, so a missing kind can't read as zero.
    if (own === undefined || own.withSender.missing > 0 || own.withoutSender.missing > 0) {
      return "–";
    }
    return `${own.withSender.count} / ${own.withoutSender.count}`;
  };
  page.table(
    `${name}: messages without a payment that were read as one, with / without the sender`,
    labels,
    [
      ["Kind", "Messages", ...tools.map(({ label }) => label)],
      ...kinds.map(([kind, { messages }]) => [
        kind,
        String(messages),
        ...tools.map(({ id }) => cell(id, kind)),
      ]),
    ],
    "A dash stands for a tool with outcomes missing.",
  );
}

/** Two rows for each tool that takes a sender. Payments stand apart, because a refusal is right for all other messages. */
function bankTable(page: Page, { tools, group, name, labels }: Part): void {
  const rows = tools.flatMap(({ id, label, knownBanks }) => {
    const own = group.tools[id];
    if (knownBanks === null || own?.banksHere === undefined) return [];
    const { known, others } = own.banksHere;
    const kinds = {
      "known-banks": `${known} of the ${knownBanks.length} that it knows`,
      "other-banks": plural(others, "other"),
    };
    return Object.entries(kinds).flatMap(([part, banks]) => {
      const both = own.parts[part];
      if (both === undefined) return [];
      const { withSender, withoutSender } = both;
      return [
        [
          label,
          banks,
          paymentsRight(withSender),
          paymentsRight(withoutSender),
          othersRight(withSender),
          othersRight(withoutSender),
        ],
      ];
    });
  });
  if (rows.length === 0) return;
  const without = tools.filter(({ knownBanks }) => knownBanks === null).map(({ label }) => label);
  page.table(
    `${name}: banks that a tool knows by their sender, and all others`,
    labels,
    [
      [
        "Tool",
        "Banks in these messages",
        "Payments right, with the sender",
        "Payments right, without it",
        "Other messages right, with the sender",
        "Other messages right, without it",
      ],
      ...rows,
    ],
    `A tool that refuses a sender gives no payment. That is right if nothing was paid and wrong otherwise. Messages about fraud name no real bank and are left out here.${without.length === 0 ? "" : ` These take no sender: ${without.join("; ")}.`}`,
    ...markNote(rows),
  );
}

function runTables(page: Page, tools: ToolInfo[], result: SetResult, name: string, labels: string) {
  const facts = tools.flatMap((tool) => {
    const own = result.runs[tool.id];
    const tally = result.groups.all?.tools[tool.id]?.parts.all;
    return own && tally ? [{ tool, own, tally }] : [];
  });
  const { "-T": ending = 0, "bank-name": bare = 0 } = result.senders;
  if (ending + bare > 0) {
    const forms = { "-S for -T": "ending", "VM-NAME-S for a name": "bank-name" } as const;
    page.table(
      `${name}: senders tried in a second form`,
      labels,
      [
        [
          "Tool",
          ...Object.keys(forms).flatMap((form) => [
            `${form}: tried`,
            `${form}: result changed`,
            `${form}: made right`,
          ]),
        ],
        ...facts.map(({ tool, own }) => [
          tool.label,
          ...Object.values(forms).flatMap((form) => {
            const { repeated, changed, madeRight } = own.rules[form];
            return [repeated, changed, madeRight].map(String);
          }),
        ]),
      ],
      "The better of the two readings counts, for every tool alike. A result has changed if the second one counts.",
    );
  }
  page.table(
    `${name}: messages without an answer`,
    labels,
    [
      [
        "Tool",
        "Failed by the 2 seconds",
        "Read once more",
        "Late again",
        "Not yet read again",
        "Other failures, with / without the sender",
      ],
      ...facts.map(({ tool, own, tally }) => {
        const others = ({ failures }: Tally) =>
          Object.entries(failures).reduce((sum, [kind, n]) => sum + (kind === "late" ? 0 : n), 0);
        const { late } = own;
        return [
          tool.label,
          ...[late.messages, late.again, late.stillLate, late.waiting].map(String),
          `${others(tally.withSender)} / ${others(tally.withoutSender)}`,
        ];
      }),
    ],
    "Every failure counts as a wrong answer, over every reading of a message, so one hidden by a better second reading still shows. If a message failed by the time limit, the one more try on a quiet computer counts.",
  );
  page.table(
    `${name}: what the code checks say, with / without the sender`,
    labels,
    [
      ["Tool", "Wrong answers doubted", "Right answers doubted"],
      ...facts.map(({ tool, own: { checks } }) => {
        const both = [checks.withSender, checks.withoutSender];
        return [
          tool.label,
          both.map(({ caught, wrong }) => `${caught} of ${wrong}`).join(" / "),
          both.map(({ doubted, right }) => `${doubted} of ${right}`).join(" / "),
        ];
      }),
    ],
    "The checks look at the text and the answer and never change a score. Here an answer is wrong if a value that it gives is wrong, and one that only leaves something out is right.",
  );
  const marks = facts.flatMap(({ tool, own }) =>
    Object.entries(own.marks).map(([mark, both]) => [
      tool.label,
      MARK_NAMES[mark] ?? mark,
      ...[both.withSender, both.withoutSender].map(
        ({ answers, right }) => `${answers}, ${right} right`,
      ),
    ]),
  );
  if (marks.length === 0) return;
  const unmarked = facts.filter(
    ({ tool: { id, marks = {} } }) =>
      UNMARKED_GENERAL_RULES.includes(id) && !Object.values(marks).includes(GENERAL_RULES),
  );
  page.table(
    `${name}: answers that carry a note`,
    labels,
    [["Tool", "Note", "With the sender", "Without it"], ...marks],
    ...(unmarked.length === 0
      ? []
      : [
          `These have general rules too, and their answers from them aren't marked yet: ${unmarked.map(({ tool }) => tool.label).join("; ")}.`,
        ]),
  );
}

/** Our own messages. `level` is that of its headings, and only the public set has the parts that explain the results. */
function ownSet(
  page: Page,
  tools: ToolInfo[],
  result: SetResult,
  group: GroupResult,
  { where, labelsOf, level }: { where: string; labelsOf: LabelsOf; level: string },
): void {
  const isPublic = where === PUBLIC;
  const partOf = (part: string, name: string, which: Parameters<LabelsOf>[0]): Part => ({
    tools,
    group,
    part,
    name: name === "" ? where : `${where}, ${name}`,
    labels: labelsOf(which),
  });
  const both = partOf(MAIN_PART, "English and Hinglish", "both");
  const hindi = partOf("hi", "Hindi", "hi");
  const all = partOf("all", "", "all");
  const someMissing = tools.some(
    ({ id }) => (group.tools[id]?.parts[MAIN_PART]?.withSender.missing.length ?? 0) > 0,
  );
  mainTable(
    page,
    both,
    ...(isPublic ? [termsOf(someMissing), ...otherWay(group.tools.pennywise)] : []),
  );
  apartTable(page, both);
  const why = isPublic ? whyLow(tools, group.tools) : [];
  if (why.length > 0) page.text(`${level} ${WHY}`, ...why);

  page.text(`${level} Looser rules, and field by field`);
  looserTable(page, both);
  differenceTable(page, both);
  fieldTable(page, both);

  const claims = tools.filter(({ claimsHindi }) => claimsHindi).map(({ label }) => label);
  page.text(
    `${level} Hindi`,
    claims.length === 0
      ? "None of these tools says that it reads Hindi."
      : `These say that they read Hindi: ${claims.join("; ")}.${claims.length === tools.length ? "" : " No other tool claims it, so a low share here is no broken promise."}`,
  );
  mainTable(page, hindi);
  apartTable(page, hindi);
  looserTable(page, hindi);

  page.text(`${level} By language, kind of message and bank`);
  const rows = tools.map(({ id, label }) => [
    label,
    ...["en", "hinglish", "hi", "all"].map((part) => {
      const own = group.tools[id]?.parts[part]?.withSender;
      return own === undefined ? "–" : allFour(own);
    }),
  ]);
  page.table(
    `${where}, by language: all four fields right, with the sender`,
    all.labels,
    [["Tool", "English", "Hinglish", "Hindi", "All"], ...rows],
    ...markNote(rows),
  );
  kindTable(page, all);
  bankTable(page, all);
  if (group === result.groups.all) {
    page.text(`${level} Second forms of a sender, failures and doubts`);
    runTables(page, tools, result, where, all.labels);
  }
}
type LabelsOf = (part: "all" | "both" | "hi") => string;
const PUBLIC = "Public messages";
const WHY = "Why some of these are so low";
/** The address of a heading on this page. */
const linkTo = (heading: string) => `#${heading.toLowerCase().replaceAll(" ", "-")}`;

function outsideSet(page: Page, tools: ToolInfo[], name: string, result: SetResult): void {
  const group = result.groups.all;
  if (group === undefined) return;
  const { messages, payments } = result;
  const { roots, paymentRoots } = group;
  const others = messages - payments;
  const part = (id: string, which: string) => group.tools[id]?.parts[which];
  const hasIntervals = tools.some(({ id }) => part(id, "payments")?.withSender.byRoot);
  const hasSender = Object.keys(result.senders).some((shape) => shape !== "none");
  const ways = hasSender
    ? (["withSender", "withoutSender"] as const)
    : (["withoutSender"] as const);
  const informed = Object.values(result.informedBy).some((n) => n > 0);
  const hasPublished = tools.some(({ id }) => group.tools[id]?.published);
  const head = [
    "Tool",
    ...ways.flatMap((way) => {
      const title = !hasSender ? "" : way === "withSender" ? ", with the sender" : ", without it";
      return [
        ...(payments > 0 ? [`Payments right${title}`] : []),
        ...(hasIntervals ? [`95% by wording${title}`] : []),
        `Read as a payment although nothing was paid${title}`,
        ...(hasPublished ? [`All messages right by the published labels${title}`] : []),
        ...(payments > 0 ? [`Fields not offered, in payments${title}`] : []),
      ];
    }),
    ...(informed ? ["Messages that its own examples informed"] : []),
  ];
  const rows = tools.map(({ id, label }) => [
    label,
    ...ways.flatMap((way) => {
      const paid = part(id, "payments")?.[way];
      const rest = part(id, "others")?.[way];
      const published = group.tools[id]?.published?.[way];
      return [
        ...(payments > 0 && paid
          ? [(hasIntervals ? counted : countOnly)(paid.right, paid, payments)]
          : []),
        ...(hasIntervals ? [range(paid?.byRoot ?? null)] : []),
        rest ? countOnly(rest.falsePayments, rest, others) : "–",
        ...(hasPublished && published ? [countOnly(published.right, published, messages)] : []),
        ...(payments > 0 ? [paid ? gaps(paid) : "–"] : []),
      ];
    }),
    ...(informed ? [String(result.informedBy[id] ?? 0)] : []),
  ]);
  const about = [
    `${plural(messages, "message")} in ${roots} independent wordings, ${payments === 0 ? "and none is a payment" : `${plural(payments, "payment")} in ${paymentRoots}`}.`,
    ...(paymentRoots >= FEWEST_PAYMENT_ROOTS || payments === 0
      ? []
      : [
          `Fewer than ${FEWEST_PAYMENT_ROOTS} independent payments, so there are counts and no intervals.`,
        ]),
    ...(hasSender ? [] : ["None comes with a sender."]),
  ];
  page.table(`\`${name}\``, OUTSIDE_LABELS, [head, ...rows], about.join(" "));
  if (hasSender || hasTrouble(result)) {
    runTables(page, tools, result, `\`${name}\``, OUTSIDE_LABELS);
  } else {
    page.text(
      "No tool crashed, or failed by the 2 seconds, on any of these messages that it read.",
    );
  }
}

const hasTrouble = ({ runs, groups }: SetResult) =>
  Object.entries(runs).some(
    ([id, { late }]) =>
      late.messages > 0 ||
      Object.keys(groups.all?.tools[id]?.parts.all?.withoutSender.failures ?? {}).length > 0,
  );

const MODELS: ReadonlySet<string> = new Set(PLANNED_SMALL_MODELS);
interface OnMain {
  tool: ToolInfo;
  own: Tally;
}
/** What each tool reads of our messages in English and Hinglish, with their sender. */
const onMain = (tools: ToolInfo[], group: GroupResult | undefined): OnMain[] =>
  tools.flatMap((tool) => {
    const own = group?.tools[tool.id]?.parts[MAIN_PART]?.withSender;
    return own === undefined ? [] : [{ tool, own }];
  });

/** Who has the most, all of them if several are level. */
function highest(list: OnMain[], of: (own: Tally) => number) {
  const count = Math.max(...list.map(({ own }) => of(own)));
  const tools = list.filter(({ own }) => of(own) === count).map(({ tool }) => tool);
  return { count, tools };
}

/** For somebody who wants to pick a tool. Nothing for as long as an outcome is missing. */
function inShort(facts: OnMain[], links: string[]): string[] {
  const { messages, payments } = facts[0]?.own ?? { messages: 0, payments: 0 };
  const isOpen = facts.some(({ own }) => own.missing.length > 0 || own.waiting > 0);
  if (payments === 0 || isOpen) return [];
  // Nobody would pick our own dozen lines, or a copy that we made ourselves.
  const most = (list: OnMain[], of: (own: Tally) => number, total: number) => {
    const { count, tools } = highest(list, of);
    const theirs = tools.filter(({ id }) => id !== DOZEN_LINES && id !== COPY);
    const names = joined(theirs.map(({ label }) => label));
    return {
      theirs,
      names,
      read: theirs.length === 1 ? "reads" : "read",
      share: percent(count / total),
    };
  };
  const right = most(facts, (own) => own.right, messages);
  const paid = most(facts, (own) => own.paymentsRight, payments);
  if (right.theirs.length === 0) return [];
  const [only] = right.theirs.length === 1 ? right.theirs : [];
  const bytes = only && MODELS.has(only.id) ? modelBytes(only.id) : undefined;
  const lines = [
    `- **${right.names} ${right.read} the most right:** ${right.share} of all${
      right.names === paid.names
        ? ` and ${paid.share} of the ${payments} payments.`
        : `.${paid.names === "" ? "" : ` ${paid.names} ${paid.read} the most payments, ${paid.share}.`}`
    }${bytes === undefined ? "" : ` It is a model with a file of ${megabytes(bytes, 0)} MB${only?.phoneSized ? "" : ", too much for a web page"}.`}`,
  ];
  const simple = facts.filter(({ tool: { id } }) => !MODELS.has(id) && id !== DOZEN_LINES);
  if (right.theirs.some(({ id }) => MODELS.has(id)) && simple.length > 0) {
    const all = most(simple, (own) => own.right, messages);
    const alone = most(simple, (own) => own.paymentsRight, payments);
    lines.push(
      `- **Of the tools without a model,** ${all.names} ${all.read} the most right, ${all.share} of all${
        all.names === alone.names
          ? ` and ${alone.share} of the payments.`
          : `, and ${alone.names} the most payments, ${alone.share}.`
      }`,
    );
  }
  lines.push(
    `- **Whoever answers "no payment" every time** gets ${percent((messages - payments) / messages)} of all and no payment right.`,
    `- **More:** ${joined(links)}.`,
  );
  return [
    `**In short,** for our ${messages} messages in English and Hinglish, with their sender:`,
    lines.join("\n"),
    "**A lead of a few points can be chance.** The table below has the intervals.",
  ];
}

/** Why the answer is the same, or isn't, without a copy that this page doesn't accept. */
function withoutCopy({ gate }: Summary, facts: OnMain[], copy: Extras["copy"]): string[] {
  if (gate.tool !== COPY || copy === undefined || copy.accepted) return [];
  const start =
    "This is our own smaller copy, which [isn't accepted](#our-smaller-copy-of-a-model).";
  const next = facts.filter(({ tool }) => tool.id !== COPY && canDecide(tool));
  const total = next[0]?.own.messages;
  if (total === undefined) return [start];
  const { count, tools } = highest(next, (own) => own.right);
  const isSame = reaches(count, total) === (gate.state === "do-not-train");
  return [
    `${start} Without it, ${joined(tools.map(({ label }) => label))} would be the highest with ${count} of ${total} (${percent(count / total)}), and the answer would be ${isSame ? "the same" : "the other one"}.`,
  ];
}

/** Our own question, which nobody needs who looks for a tool. So it comes last. */
function questionPart(
  page: Page,
  summary: Summary,
  facts: OnMain[],
  labels: string,
  copy: Extras["copy"],
) {
  const { gate, sets } = summary;
  const perfect = sets.dev?.groups.all?.perfect ?? null;
  page.text(
    "## Is a model of our own needed?",
    `The rule was fixed before any tool ran. It looks at the English and Hinglish messages of the public set, with their sender, and at the tools that report all four fields and need at most 65 MB. If the highest of them reads under ${LIMIT_PERCENT}% right in all four fields, we train a model. Otherwise we don't.`,
  );
  const named = facts.find(({ tool }) => tool.id === gate.tool);
  if (gate.state === "waiting" || named === undefined) {
    page.text(`**No answer yet.** ${gate.reason ?? "The tool that decides it has no results."}`);
  } else {
    const { messages, right, rightAsSent } = named.own;
    const verdict =
      gate.state === "train"
        ? "**We train a model.**"
        : "**We don't train a model, because an existing tool is good enough by this rule.**";
    // In whole numbers, because 91.96% looks like 92.0%.
    const needed = Math.ceil((LIMIT_PERCENT * messages) / 100);
    const interval = gate.interval ? ` Its interval is ${range(gate.interval)}.` : "";
    page.text(
      `${verdict} ${named.tool.label} reads ${right} of ${messages} messages right (${percent(right / messages)}), and ${LIMIT_PERCENT}% needs ${needed}.${interval} With the senders as they are it reads ${rightAsSent} right (${percent(rightAsSent / messages)}).`,
      ...withoutCopy(summary, facts, copy),
      ...(gate.counterpartyDecides
        ? [
            "Without the counterparty, a tool would reach the limit. So the answer hangs on names alone.",
          ]
        : []),
    );
  }
  if (perfect !== null) {
    page.text(
      `The share decides, not its interval. No tool can prove ${LIMIT_PERCENT}% on these messages: even one that reads all of them right gets ${range(perfect)}.`,
    );
  }
  const [first] = facts;
  if (first === undefined) return;
  const { messages, endingSenders } = first.own;
  const rows = facts.map(({ tool, own }) => [
    tool.label,
    marked(counted(own.rightAsSent, own, messages), own),
    allFour(own),
    own.missing.length > 0 ? "–" : String(own.rescued),
  ]);
  page.table(
    "What each tool reads of our messages in English and Hinglish, with the senders as they are and in the better of two forms",
    labels,
    [
      ["Tool", "Senders as they are", "The better of two forms", "Right only in the second form"],
      ...rows,
    ],
    `Of these ${messages} messages, ${endingSenders} have a sender that ends in -T, and a tool may take only -S. So every tool reads them both ways, and the better one counts, here and in all other tables. [Why](../docs/method.md#what-each-tool-gets). If the two columns would give different answers, a person decides.`,
    ...markNote(rows),
  );
}

/** What the README says about the results: the answer, and a table short enough for a first look. */
export function frontPage({ tools, sets }: Summary, { both }: Statuses): Record<string, string> {
  const group = sets.dev?.groups.all;
  if (group === undefined) throw new Error("the README needs the results of our own messages");
  // Our smaller copy of a model stands in the report, beside the original.
  const theirs = tools.filter(({ id }) => id !== COPY);
  const facts = onMain(theirs, group);
  const { messages, payments } = facts[0]?.own ?? { messages: 0, payments: 0 };
  const most = (list: OnMain[]) => {
    const { count, tools: first } = highest(list, (own) => own.paymentsRight);
    return { share: percent(count / payments), id: first.length === 1 ? first[0]?.id : undefined };
  };
  const model = most(facts.filter(({ tool }) => MODELS.has(tool.id)));
  const rules = most(facts.filter(({ tool }) => !MODELS.has(tool.id) && tool.id !== DOZEN_LINES));
  const bytes = model.id === undefined ? undefined : modelBytes(model.id);
  if (bytes === undefined) throw new Error("no single model reads the most payments");
  const kindOf = ({ id }: ToolInfo) =>
    MODELS.has(id) ? "Model" : id === DOZEN_LINES ? "Rules, ours" : "Rules";
  const part = { tools: theirs, group, part: MAIN_PART, name: "", labels: "" };
  // The header has the totals, so that the table fits a phone.
  const share = (cell: string) => cell.replace(/ \(\d+ of \d+\)/, "");
  const listed = ranked(part).map(({ tool, both: { withSender } }) => ({ tool, own: withSender }));
  const rows = listed.map(({ tool, own }) => [
    linked(tool.label),
    kindOf(tool),
    share(paymentsRight(own)),
    share(allFour(own)),
    range(own.byRoot),
  ]);
  const rest = messages - payments;
  const silent = [NO_PAYMENT, "–", percent(0), percent(rest / messages), "–"];
  const above = listed.filter(({ own }) => own.right > rest).length;
  return {
    answer: `**Not well yet.** On our invented messages, a small language model of ${megabytes(bytes, 0)} MB reads **${model.share} of the payments** fully right. The highest of the tools that work by rules reads ${rules.share}.`,
    table: [
      tableText([
        [
          "Tool",
          "Kind",
          `Of ${payments} payments`,
          `Of all ${messages} messages`,
          "95% interval, all",
        ],
        ...rows.toSpliced(above, 0, silent),
      ]),
      `_${devLabels(both)}_`,
      ...markNote(rows),
    ].join("\n\n"),
  };
}

export function reportPage(summary: Summary, statuses: Statuses, extras: Extras = {}): string {
  const { tools, sets, missing } = summary;
  const changed = changedSince(tools, extras.code);
  const page = new Page(...changed);
  const dev = sets.dev;
  const labelsOf: LabelsOf = (part) => devLabels(statuses[part]);
  const facts = onMain(tools, dev?.groups.all);
  const isExplained = whyLow(tools, dev?.groups.all?.tools ?? {}).length > 0;
  page.text(
    "# Results",
    "How often each tool reads a bank message right: direction, amount, account and name, all four. Our own messages are invented. For the others, their publishers say so. So nothing here says how a tool does on a real inbox.",
    ...warningOf(statuses.all),
    ...changed,
    ...inShort(facts, [
      ...(isExplained ? [`[why some are so low](${linkTo(WHY)})`] : []),
      ...(extras.speed ? ["[how fast they are](#speed-and-memory)"] : []),
      "[versions, licences and links](#the-tools)",
    ]),
  );
  if (dev?.groups.all) {
    page.text("## Our public messages");
    ownSet(page, tools, dev, dev.groups.all, { where: PUBLIC, labelsOf, level: "###" });
    if (dev.leftOut > 0) page.text(`Left out for want of a sure label: ${dev.leftOut}.`);
  }
  const outside = OPEN_SETS.filter((name) => name !== "dev" && sets[name]);
  if (outside.length > 0) {
    page.text(
      "## Messages by other people",
      "[Which messages these are](../docs/outside-sets.md), and where we changed a label. No conclusion rests on one of these sets alone.",
    );
    for (const name of outside) outsideSet(page, tools, name, sets[name] as SetResult);
  }
  const closed = sets[CLOSED];
  if (closed) {
    const close =
      closed.closeToPublic > 0
        ? ` ${closed.closeToPublic} more wordings are close to a public one without saying the same; they are counted with the rest and never joined to it.`
        : "";
    page.text(
      "## The closed test",
      `Results are given for all wordings and for those that no public one resembles. For a system that was tuned on the public messages, the second are the ones that count.${close} [Why](../docs/SEALED_TEST.md#wordings-that-resemble-the-public-set).`,
    );
    const own = tools.filter(({ id }) => closed.runs[id]);
    for (const [name, group] of Object.entries(closed.groups)) {
      const where =
        name === UNLIKE_PUBLIC
          ? `The ${group.wordings} wordings without a public counterpart`
          : `All ${group.wordings} wordings`;
      page.text(`### ${where}`);
      ownSet(page, own, closed, group, { where, labelsOf: () => CLOSED_LABELS, level: "####" });
    }
  }
  if (extras.speed) speedPart(page, tools, extras.speed, extras.machine);
  const codeOf = (id: string) => {
    const code = extras.code?.[id];
    return code === undefined ? "" : ` Code: \`${code.version.slice(0, 8)}\`.`;
  };
  page.text(
    "## The tools",
    tools
      .map(
        ({ id, label, version, licence, offered }) =>
          `- **${linked(label)}**, version ${version}, ${licence === "none stated" ? "no licence stated" : licence}. Reports: ${offered.map((field) => FIELD_NAMES[field]).join(", ")}.${codeOf(id)}${CORRECTED.has(id) ? " Its adapter was corrected after the first results were known." : ""}`,
      )
      .join("\n"),
    ...(tools.some(({ id }) => codeOf(id))
      ? [
          "**Code** names the version of the code that a tool was measured with. It is the start of a hash over its adapter and everything else here that decides its answers.",
        ]
      : []),
    ...(tools.some(({ id }) => CORRECTED.has(id))
      ? [
          "The corrected tools read all messages again, and the figures here are the later ones. The adapters of all other tools are those of the first run. [What was corrected and why, with the earlier figures](../docs/method.md#what-we-changed-after-the-first-results).",
          "To find more such mistakes, AI, not a person, read 20 wrong answers of each tool except our own dozen lines. [What came out](../docs/method.md#which-wrong-answers-we-look-at).",
        ]
      : []),
    "## How this was measured",
    ...(extras.machine ? [ranOn(extras.machine)] : []),
    "This page is written by `npm run report` from the files beside it. [How the tools are run](../docs/method.md), and [what counts as right](../docs/LABEL_GUIDE.md).",
    "## Missing outcomes",
    missing.length === 0
      ? "None: every tool has an outcome for every message that it should have read."
      : missing
          .map(({ set, tool, ids }) => {
            const label = tools.find(({ id }) => id === tool)?.label ?? tool;
            const which = ids === "all" ? "all messages" : ids.map((id) => `\`${id}\``).join(", ");
            return `- ${label} on \`${set}\`: ${which}`;
          })
          .join("\n"),
  );
  if (extras.copy) {
    const others = OUTSIDE_LABELS.replace("Labels: ", "");
    const labels = `${labelsOf("all")} For the messages by other people: ${others}`;
    copyPart(page, extras.copy, labels);
  }
  questionPart(page, summary, facts, labelsOf("both"), extras.copy);
  return page.toString();
}

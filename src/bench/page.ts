/** Writes the report as a page. Every table goes through `table`, which can't be called without a line on the labels. */
import lock from "../../data/sources.lock.json" with { type: "json" };
import type { Status } from "../check/status.ts";
import { FIELDS, type Field } from "../core/types.ts";
import { FEWEST_PAYMENT_ROOTS } from "../external/load.ts";
import { BANKS } from "../messages/values.ts";
import { copyPart, type Extras, ranOn, speedPart } from "./extras.ts";
import { LIMIT_PERCENT } from "./gate.ts";
import {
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

const FIELD_NAMES: Record<Field, string> = {
  direction: "direction",
  amountPaise: "amount",
  accountTail: "account",
  counterparty: "counterparty",
};
/** The tools whose adapter had a mistake that was corrected after the first results. docs/method.md says which. */
export const CORRECTED: ReadonlySet<string> = new Set(["altslate", "altslate-shrunk", "indicfin"]);
const MARK_NAMES: Record<string, string> = {
  "repository-only": "read with a template that its npm package leaves out",
  "general-rules": "read with its general rules, which its author marks with low confidence",
};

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
/** A share as a percent, always rounded down, so that 91.96% never reads as 92.0%. */
const shareDown = (right: number, total: number) =>
  total === 0 ? "–" : `${(Math.floor((right / total) * 1000 + 1e-9) / 10).toFixed(1)}%`;
const range = (ends: Ends | null, unit = "%") =>
  ends === null
    ? "–"
    : `${(100 * ends.low).toFixed(1)} to ${(100 * ends.high).toFixed(1)}${unit === "%" ? "%" : ` ${unit}`}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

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
  Object.keys(notOffered).length > 0 ? `${share} ${INCOMPLETE}` : share;
const allFour = (tally: Tally): string =>
  marked(counted(tally.right, tally, tally.messages), tally);
const INCOMPLETE_NOTE = `${INCOMPLETE} The tool doesn't offer all four fields for some payments, and none of those can be right here. That isn't a wrong answer, but the share can't be compared with that of a tool that offers all four.`;

/** Counts alone, for sets that are too small for a share to mean much. */
function countOnly(n: number, tally: Pick<Tally, "missing">, of: number): string {
  if (of === 0) return "–";
  const gap = tally.missing.length;
  if (gap >= of) return `no outcomes for ${of}`;
  return gap > 0 ? `${n} of ${of}, ${gap} missing` : `${n} of ${of}`;
}

/** Which fields a tool didn't offer, and for how many payments. */
function gaps({ notOffered, payments }: Tally): string {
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

/** Highest first. A tool with outcomes missing has no place in that order and comes last. */
function ranked(tools: ToolInfo[], of: (id: string) => Tally | undefined): ToolInfo[] {
  const key = ({ id }: ToolInfo) => {
    const tally = of(id);
    return tally === undefined || tally.missing.length > 0 ? -1 : tally.right;
  };
  return tools.toSorted((a, b) => key(b) - key(a));
}

function mainTables(
  page: Page,
  tools: ToolInfo[],
  group: GroupResult,
  part: string,
  name: string,
  labels: string,
): void {
  const of = (id: string) => group.tools[id]?.parts[part];
  const listed = ranked(tools, (id) => of(id)?.withSender);
  const { messages = 0, payments = 0 } = of(tools[0]?.id ?? "")?.withSender ?? {};
  const isShort = listed.every(({ id }) => of(id)?.withSender.byRoot === null);
  const rows = listed.flatMap((tool) => {
    const both = of(tool.id);
    if (both === undefined) return [];
    const { withSender: own, withoutSender: bare } = both;
    return [
      [
        tool.label,
        allFour(own),
        ...(isShort ? [] : [range(own.byRoot), range(own.byBank)]),
        allFour(bare),
        ...(isShort ? [] : [range(bare.byRoot)]),
      ],
    ];
  });
  page.table(
    `${name}: all four fields right, ${messages} messages, ${payments} of them payments`,
    labels,
    [
      [
        "Tool",
        "With the sender",
        ...(isShort ? [] : ["95% by wording", "95% by bank"]),
        "Without the sender",
        ...(isShort ? [] : ["95% by wording"]),
      ],
      ...rows,
    ],
    INCOMPLETE_NOTE,
    ...(isShort
      ? [
          `Counts and shares only: a tool with outcomes missing gets no interval, and neither do payments with fewer than ${FEWEST_PAYMENT_ROOTS} independent wordings.`,
        ]
      : []),
  );
  const rest = messages - payments;
  page.table(
    `${name}: payments and other messages apart, with the sender`,
    labels,
    [
      [
        "Tool",
        "Payments right in all four fields",
        "Other messages right",
        "Read as a payment",
        "Of these, right in all four fields",
      ],
      ...listed.flatMap(({ id, label }) => {
        const own = of(id)?.withSender;
        if (own === undefined) return [];
        if (own.missing.length > 0) return [[label, "–", "–", "–", "–"]];
        return [
          [
            label,
            marked(counted(own.paymentsRight, own, payments), own),
            counted(own.right - own.paymentsRight, own, rest),
            countOnly(own.readAsPayment, own, messages),
            marked(counted(own.paymentsRight, own, own.readAsPayment), own),
          ],
        ];
      }),
    ],
    "A tool that answers only when it is sure should do well in the last column, and pays for it in the first.",
    INCOMPLETE_NOTE,
    ...(messages === 0
      ? []
      : [
          `Whoever says "no payment" to every message gets ${percent(rest / messages)} (${rest} of ${messages}) of all messages right.`,
        ]),
  );
  page.table(
    `${name}: the same with looser rules, with the sender`,
    labels,
    [
      [
        "Tool",
        "All four fields",
        "Counterparty left out",
        "Lenient counterparty",
        "Right on what it offers",
        "Fields not offered, in payments",
      ],
      ...listed.flatMap(({ id, label }) => {
        const own = of(id)?.withSender;
        if (own === undefined) return [];
        return [
          [
            label,
            allFour(own),
            counted(own.withoutCounterparty, own, messages),
            counted(own.lenientCounterparty, own, messages),
            counted(own.rightOnOffered, own, messages),
            own.missing.length > 0 ? "–" : gaps(own),
          ],
        ];
      }),
    ],
    INCOMPLETE_NOTE,
  );
}

function fieldTable(
  page: Page,
  tools: ToolInfo[],
  group: GroupResult,
  part: string,
  name: string,
  labels: string,
): void {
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

function differenceTable(
  page: Page,
  tools: ToolInfo[],
  { differences, perfect }: GroupResult,
  name: string,
  labels: string,
): void {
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

function kindTable(
  page: Page,
  tools: ToolInfo[],
  group: GroupResult,
  name: string,
  labels: string,
): void {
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

function bankTable(
  page: Page,
  tools: ToolInfo[],
  group: GroupResult,
  name: string,
  labels: string,
): void {
  const rows = tools.map(({ id, label, knownBanks }) => {
    const parts = group.tools[id]?.parts;
    const [known, others] = [parts?.["known-banks"], parts?.["other-banks"]];
    if (knownBanks === null || known === undefined || others === undefined) {
      return [label, "takes no sender", "–", "–", "–", "–"];
    }
    const cells = [known, others].flatMap(({ withSender, withoutSender }) =>
      [withSender, withoutSender].map((tally) => counted(tally.right, tally, tally.messages)),
    );
    return [label, `${knownBanks.length} of ${BANKS.length}`, ...cells];
  });
  page.table(
    `${name}: banks that a tool knows by their sender, and all others`,
    labels,
    [
      [
        "Tool",
        "Bank senders it knows",
        "Known banks, with the sender",
        "Without it",
        "Other banks, with the sender",
        "Without it",
      ],
      ...rows,
    ],
    "A tool that refuses a sender gives no payment. That is right if nothing was paid and wrong otherwise. Messages about fraud name no real bank and are left out here.",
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
    const rule = (counts: { repeated: number; changed: number; madeRight: number }) =>
      [counts.repeated, counts.changed, counts.madeRight].map(String);
    page.table(
      `${name}: senders tried in a second form`,
      labels,
      [
        [
          "Tool",
          "-S for -T: tried",
          "Result changed",
          "Made right",
          "VM-NAME-S for a name: tried",
          "Result changed",
          "Made right",
        ],
        ...facts.map(({ tool, own }) => [
          tool.label,
          ...rule(own.rules.ending),
          ...rule(own.rules["bank-name"]),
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
  if (marks.length > 0) {
    page.table(`${name}: answers that carry a note`, labels, [
      ["Tool", "Note", "With the sender", "Without it"],
      ...marks,
    ]);
  }
}

function ownSet(
  page: Page,
  tools: ToolInfo[],
  result: SetResult,
  group: GroupResult,
  where: string,
  labelsOf: (part: "all" | "both" | "hi") => string,
): void {
  const both = `${where}, English and Hinglish`;
  mainTables(page, tools, group, MAIN_PART, both, labelsOf("both"));
  differenceTable(page, tools, group, both, labelsOf("both"));
  fieldTable(page, tools, group, MAIN_PART, both, labelsOf("both"));
  mainTables(page, tools, group, "hi", `${where}, Hindi`, labelsOf("hi"));
  const claims = tools.filter(({ claimsHindi }) => claimsHindi).map(({ label }) => label);
  page.text(
    claims.length === 0
      ? "None of these tools says that it reads Hindi."
      : `These say that they read Hindi: ${claims.join("; ")}.`,
  );
  page.table(`${where}, by language: all four fields right, with the sender`, labelsOf("all"), [
    ["Tool", "English", "Hinglish", "Hindi", "All"],
    ...tools.map(({ id, label }) => [
      label,
      ...["en", "hinglish", "hi", "all"].map((part) => {
        const own = group.tools[id]?.parts[part]?.withSender;
        return own === undefined ? "–" : allFour(own);
      }),
    ]),
  ]);
  kindTable(page, tools, group, where, labelsOf("all"));
  bankTable(page, tools, group, where, labelsOf("all"));
  if (group === result.groups.all) runTables(page, tools, result, where, labelsOf("all"));
}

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
        ...(hasIntervals ? ["95% by wording"] : []),
        `Read as a payment although nothing was paid${title}`,
        ...(hasPublished ? [`All messages right by the published labels${title}`] : []),
      ];
    }),
    ...(payments > 0 ? ["Fields not offered, in payments"] : []),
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
      ];
    }),
    ...(payments > 0
      ? [
          part(id, "payments")?.withoutSender.missing.length
            ? "–"
            : gaps(part(id, "payments")?.withoutSender as Tally),
        ]
      : []),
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

function gateText({ gate, tools }: Summary, main: GroupResult | undefined): string[] {
  const rule = `The rule was fixed before any tool ran. It looks at the English and Hinglish messages of the public set, with their sender, and at the tools that report all four fields and need at most 65 MB. If the highest of them reads under ${LIMIT_PERCENT}% right in all four fields, we train a model. Otherwise we don't.`;
  const limits =
    main?.perfect == null
      ? []
      : [
          `The share decides, not its interval. No tool can prove ${LIMIT_PERCENT}% on these messages: even one that reads all of them right gets ${range(main.perfect)}.`,
        ];
  if (gate.state === "waiting") return [rule, `**No answer yet.** ${gate.reason}`, ...limits];
  const label = tools.find(({ id }) => id === gate.tool)?.label ?? gate.tool;
  const interval = gate.interval ? `, with an interval of ${range(gate.interval)}` : "";
  const verdict =
    gate.state === "train"
      ? "**We train a model.**"
      : "**We don't train a model, because an existing tool is good enough by this rule.**";
  // Rounded down, so that 91.96% never reads as 92.0%.
  const share = `${(Math.floor((gate.coreExact ?? 0) * 1000 + 1e-9) / 10).toFixed(1)}%`;
  const asSent = `${(Math.floor((gate.coreExactAsSent ?? 0) * 1000 + 1e-9) / 10).toFixed(1)}%`;
  const names = gate.counterpartyDecides
    ? [
        "Without the counterparty, a tool would reach the limit. So the answer hangs on names alone.",
      ]
    : [];
  return [
    rule,
    `${verdict} ${label} reads ${share} right${interval}. With the senders exactly as sent, before the second-form rule, it reads ${asSent} right.`,
    ...names,
    ...limits,
  ];
}

/** Per tool, what the sender rule changed on the messages the rule looks at. */
function gateTable(page: Page, tools: ToolInfo[], group: GroupResult, labels: string): void {
  const of = (id: string) => group.tools[id]?.parts[MAIN_PART]?.withSender;
  const facts = tools.flatMap((tool) => {
    const own = of(tool.id);
    return own ? [{ tool, own }] : [];
  });
  const first = facts[0]?.own;
  if (first === undefined) return;
  const cell = (own: NonNullable<ReturnType<typeof of>>, right: number) =>
    own.missing.length > 0 ? "–" : shareDown(right, own.messages);
  page.table(
    "What each tool reads of the English and Hinglish public messages, as sent and with the sender rule",
    labels,
    [
      ["Tool", "As sent", "With the sender rule", "Rescued by the rule"],
      ...facts.map(({ tool, own }) => [
        tool.label,
        cell(own, own.rightAsSent),
        cell(own, own.right),
        own.missing.length > 0 ? "–" : String(own.rescued),
      ]),
    ],
    `Of these ${first.messages} messages, ${first.endingSenders} have a sender ending in -T, where the second form can apply. The rule weighs the share with the sender rule; the as-sent share shows what the rule changed. Shares are rounded down here, because the rule has a limit that none may reach by rounding.`,
  );
}

export function reportPage(summary: Summary, statuses: Statuses, extras: Extras = {}): string {
  const { tools, sets, missing } = summary;
  const changed = changedSince(tools, extras.code);
  const page = new Page(...changed);
  const dev = sets.dev;
  const labelsOf = (part: "all" | "both" | "hi") => devLabels(statuses[part]);
  page.text(
    "# Results",
    "How often each tool read a message right. All messages are invented, so nothing here says how a tool does on a real inbox. This page is written by `npm run report` from the files beside it. [What counts as right](../docs/LABEL_GUIDE.md), and [how the tools are run](../docs/method.md).",
    ...warningOf(statuses.all),
    ...(extras.machine ? [ranOn(extras.machine)] : []),
    ...changed,
    "- **All four fields** means that direction, amount, account and counterparty are all right. If nothing was paid, only the direction counts.\n- **95% by wording** counts messages that say the same as one, however many there are. **By bank** does the same with banks.\n- **A message that a tool can't read counts as no payment.** So does one from a sender that it refuses.\n- **Where outcomes are missing**, the table says how many. Such a tool gets no share and no interval.",
    "## Is a model of our own needed?",
    ...gateText(summary, dev?.groups.all),
  );
  if (dev?.groups.all) {
    page.text("## Our public messages");
    // The same per-tool shares the main tables already show, so it is no earlier hint at who leads.
    gateTable(page, tools, dev.groups.all, labelsOf("both"));
    ownSet(page, tools, dev, dev.groups.all, "Public messages", labelsOf);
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
      const which =
        name === UNLIKE_PUBLIC
          ? `The ${group.wordings} wordings without a public counterpart`
          : `All ${group.wordings} wordings`;
      page.text(`### ${which}`);
      ownSet(page, own, closed, group, which, () => CLOSED_LABELS);
    }
  }
  if (extras.speed) speedPart(page, tools, extras.speed, extras.machine);
  if (extras.copy) {
    const others = OUTSIDE_LABELS.replace("Labels: ", "");
    const labels = `${labelsOf("all")} For the messages by other people: ${others}`;
    copyPart(page, extras.copy, labels);
  }
  page.text("## Missing outcomes");
  page.text(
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
  );
  return page.toString();
}

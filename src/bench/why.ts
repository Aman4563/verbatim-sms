/**
 * Why some tools read so few of our payments right, in words.
 *
 * Every figure is worked out from the results, and a sentence is left out if they don't bear it out any more. What the results
 * can't show stands here as a constant or without a figure, and tests compare it with the tools and with our messages.
 */
import { COPIED } from "../messages/overlap.ts";
import { MAIN_KNOWN, MAIN_OTHERS, MAIN_PART, type Tally, type ToolResult } from "./report.ts";
import type { ToolInfo } from "./tools.ts";

/** How many patterns smsledger has. tests/results.test.ts counts them in the tool. */
export const SMSLEDGER_PATTERNS = 50;

/**
 * How many are right without a sender: as we read them with PennyWise, and as its Android app would. The second isn't part of
 * a run. tests/docker/pennywise-ways.test.ts counts both again.
 */
export const PENNYWISE_WAYS = {
  ours: { messages: 315, asPublished: 99, asAndroid: 115 },
  ourPayments: { messages: 220, asPublished: 24, asAndroid: 40 },
  otherPayments: { messages: 394, asPublished: 56, asAndroid: 51 },
} as const;

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** The number of banks that a tool knows, such as "three banks". */
const banks = ({ knownBanks }: ToolInfo) => {
  const n = knownBanks?.length ?? 0;
  return `${WORDS[n] ?? n} ${n === 1 ? "bank" : "banks"}`;
};

/** How a tool did on our messages in English and Hinglish, with the sender. */
interface Facts {
  tool: ToolInfo;
  all: Tally;
  /** The banks that it knows by their sender, and all others. */
  known: Tally;
  others: Tally;
  /** How many payments it takes for one, of all and of those from other banks. */
  read: number;
  readOfOthers: number;
}
/** What to say of a tool after its name, or null if the results say something else. */
type Reason = (facts: Facts) => string | null;

const REASONS: Record<string, Reason> = {
  smsledger: ({ tool, all, known, others, read }) =>
    read > 0
      ? null
      : `answers only if a message follows one of its ${SMSLEDGER_PATTERNS} patterns for ${banks(tool)}. None of these ${all.payments} payments does: ${others.payments} come from other banks, and ${known.payments} from its own banks with other wordings.`,
  "indian-bank": ({ tool, known, others, read, readOfOthers }) =>
    readOfOthers > 0 || read === 0
      ? null
      : `has rules for ${banks(tool)} and refuses the other ${others.payments} payments by their sender. The remaining ${known.payments} have no wording that it knows. It reads ${read} of them with its general rules, ${known.paymentsRight} right.`,
  omoi: ({ tool, all, others, readOfOthers }) =>
    readOfOthers > 0 || tool.offered.includes("accountTail")
      ? null
      : `never gives an account, so no payment can be right in all four fields. It refuses ${others.payments} by their sender. On what it offers, ${all.paymentsRightOnOffered} of the ${all.payments} are right.`,
  pennywise: ({ all, others, read, readOfOthers }) => {
    const { amountPaise: amounts = 0, counterparty: names = 0 } = all.whenRead;
    if (readOfOthers > 0 || read === 0 || all.notOffered.counterparty !== undefined) return null;
    const amountIn = amounts === read ? `all ${read}` : `${amounts} of these`;
    return `reads ${read} of the ${all.payments}, and the amount is right in ${amountIn}. In ${read - names} of them the name is missing, wrong or made up. It takes none of the other ${all.payments - read} for a payment: ${others.payments} are from banks that it doesn't know, and most of the rest have none of the words that its first check looks for, such as "debited" or "spent".`;
  },
};
/** The same for a tool that takes no sender. */
const WITHOUT_BANKS: Record<string, (all: Tally) => string> = {
  "transaction-sms-parser": (all) => {
    const right = (field: "amountPaise" | "accountTail" | "counterparty") =>
      all.fields[field]?.right ?? 0;
    // Only a payment that is taken for one can have the right direction.
    return `has the amount right in ${right("amountPaise")} of the ${all.payments}, the account in ${right("accountTail")}, the direction in ${all.whenRead.direction ?? 0} and the name in ${right("counterparty")}. It also reads ${all.falsePayments} of the ${all.messages - all.payments} other messages as payments.`;
  },
};

function reasonOf(tool: ToolInfo, result: ToolResult | undefined): string | null {
  const tallyOf = (part: string) => result?.parts[part]?.withSender;
  const [all, known, others] = [MAIN_PART, MAIN_KNOWN, MAIN_OTHERS].map(tallyOf);
  // Without all outcomes, any count here could be too low.
  if (all === undefined || all.missing.length > 0 || all.payments === 0) return null;
  const alone = WITHOUT_BANKS[tool.id];
  if (alone !== undefined) return alone(all);
  if (known === undefined || others === undefined) return null;
  const readIn = ({ readAsPayment, falsePayments }: Tally) => readAsPayment - falsePayments;
  const facts = { tool, all, known, others, read: readIn(all), readOfOthers: readIn(others) };
  return REASONS[tool.id]?.(facts) ?? null;
}

/** The part as paragraphs, or none if there is nothing to explain. */
export function whyLow(tools: readonly ToolInfo[], results: Record<string, ToolResult>): string[] {
  const reasons = [...Object.keys(REASONS), ...Object.keys(WITHOUT_BANKS)].flatMap((id) => {
    const tool = tools.find((one) => one.id === id);
    const reason = tool && reasonOf(tool, results[id]);
    // "smsledger (repository version)" is plain smsledger here.
    return reason ? [`- **${tool.label.replace(/ \(.*\)$/, "")}** ${reason}`] : [];
  });
  if (reasons.length === 0) return [];
  const model = tools.some(({ id }) => id === "altslate")
    ? " altslate small learned from [messages that a larger model wrote](../docs/outside-sets.md#where-a-tool-is-on-home-ground). An AI wrote ours too, which may favour it."
    : "";
  return [
    `Most of the tools without a model look for wordings that they know. Our messages never share ${COPIED} words in a row with their files, [on purpose](../docs/provenance.md#copy-check). That is harder on them than on a model, and doesn't show how they do on the messages they were made for.${model}`,
    reasons.join("\n"),
    "These figures are for the payments above, with the sender. [More on the banks and wordings that they know](../docs/method.md#which-banks-they-know).",
  ];
}

/** What PennyWise would read without a sender if we had taken the other of its two ways, or none if it isn't known. */
export function otherWay(result: ToolResult | undefined): string[] {
  const own = result?.parts[MAIN_PART]?.withoutSender;
  const { messages, asPublished, asAndroid } = PENNYWISE_WAYS.ours;
  if (own?.messages !== messages || own.right !== asPublished) return [];
  return [
    `Without a sender, PennyWise's Android app reads another way. That way it would get ${asAndroid} of ${messages} right and not ${asPublished}. The ${asAndroid} was counted by a test, not in the run. [Why we don't take it](../docs/method.md#pennywise-without-a-sender).`,
  ];
}

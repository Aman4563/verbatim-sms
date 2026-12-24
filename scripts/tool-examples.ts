/**
 * Run each tool on the examples in its own files at the pinned revision, through our adapter.
 *
 * 1. Does the adapter give what the example says? This also shows that packing changed nothing.
 * 2. Is an example read the same way with our invented payment IDs, phone numbers and links in it?
 *
 * If a tool can't be downloaded, its examples are left out with a warning.
 *
 * Output names examples, not their text. The tools never see our messages here.
 *
 * Usage: node scripts/tool-examples.ts [--jvm | --models] [--details]
 *   --jvm  the two Kotlin tools, in their container, instead of the JavaScript tools. They are asked with the
 *          sender of an example and without it, because one of them then looks for the bank in the text.
 *   --models  the small models instead, after npm run models. The card of IndicFin-Edge v2 has no example, so it is left
 *          out. Our copy of altslate small is asked for what the card of the original says
 *   --details  both answers wherever one of our values changes the answer
 */
import lock from "../data/models.lock.json" with { type: "json" };
import type { ToolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { HELPLINE, ID_ENDINGS, INVENTED_ENDINGS, LINKS } from "../src/messages/values.ts";
import type { GuardedTool } from "../src/tools/guard.ts";
import { inContainer, jvmTools } from "../src/tools/jvm.ts";
import { type Tool, tools } from "../src/tools/registry.ts";
import { type Example, examples, type Values } from "./examples.ts";
import { orWarn } from "./tool-source.ts";

/** One kind of value, what we write in its place, and what to compare it with if not the example itself. */
interface Swap {
  form: string;
  pattern: RegExp;
  ours: (found: string) => string;
  other?: (found: string) => string;
}
// Some alerts write "spent@", "withdrawn@" or "debited@" before a place or a bank. That is no payment ID.
const PAYMENT_ID =
  /(?<![\w.-])(?!(?:spent|withdrawn|debited)@)[A-Za-z0-9][\w.-]*@[A-Za-z]{2,}\b(?!\.[a-z])/g;
const MOBILE = /(?<!\d)(?:\+?91)?[6-9]\d{9}(?!\d)/g;
const OUR_NAME = "trivenitest4821";
const ending = (name: string) => (found: string) => `${found.split("@")[0]}@${name}`;
const swaps: Swap[] = [
  // The name with the same ending in both, so that a change is the fault of our name.
  ...ID_ENDINGS.map((name) => ({
    form: `our name, @${name}`,
    pattern: PAYMENT_ID,
    ours: () => `${OUR_NAME}@${name}`,
    other: ending(name),
  })),
  // Only the ending. The first ten are real, so a change there is the tool's own.
  ...[...ID_ENDINGS, ...INVENTED_ENDINGS].map((name) => ({
    form: `ending alone, @${name}`,
    pattern: PAYMENT_ID,
    ours: ending(name),
  })),
  {
    form: "phone number",
    pattern: MOBILE,
    ours: (found) => found.replace(/\d{10}$/, "5123456789"),
  },
  { form: "helpline", pattern: /(?<!\d)1800[\d ]{4,9}\d(?!\d)/g, ours: () => HELPLINE },
  ...LINKS.map((name) => ({
    form: `link, ${name}`,
    pattern: /https?:\/\/\S+|\bbit\.ly\/\S+|(?<!@)\b[a-z]+\.(?:com|in)\b\S*/g,
    ours: () => `https://${name}.example/12345`,
  })),
];

const readWith = async (tool: Tool, text: string, sender: string | null): Promise<Reading> =>
  tool.read({ sender, text } as ToolInput);

/** The reading of a text with some values replaced. In the reading they are written as "#", to compare it. */
async function readSwapped(
  tool: Tool,
  { text, sender, expected }: Example,
  pattern: RegExp,
  by: (found: string) => string,
) {
  const values: string[] = [];
  const swap = (part: string) =>
    part.replace(pattern, (found) => {
      // "Paid on amazon.in": the name of the shop, not a link.
      if (!found.includes("@") && found === expected.counterparty) return found;
      const value = by(found);
      values.push(value);
      return value;
    });
  const reading = await readWith(tool, swap(text), sender?.startsWith("+") ? swap(sender) : sender);
  let name = reading.counterparty?.toLowerCase() ?? null;
  for (const value of values) {
    // Omoi gives only the part of an ID before the "@".
    const [local = ""] = value.split("@");
    if (name === local.toLowerCase()) name = "# before the @";
    // PennyWise gives only the start of a phone number.
    name = name?.replace(value.toLowerCase(), "#").replace(`${value.slice(0, 4)}****`, "#") ?? null;
  }
  const { direction, amountPaise, accountTail, failed } = reading;
  return {
    found: values.length,
    name,
    rest: JSON.stringify([direction, amountPaise, accountTail, failed]),
    asDocumented: Object.entries(expected).every(([field, value]) => agrees(reading, field, value)),
  };
}

/** Whether the answer has the value. PennyWise's own labels are no names: its reading then says so in a note. */
const agrees = (reading: Reading, field: string, value: unknown): boolean =>
  reading[field as keyof Values] === value ||
  (field === "counterparty" &&
    reading.counterparty === null &&
    reading.note?.includes(`its label "${value}" isn't a name`) === true);

/** Changes that we know, so that only a new one fails the run. docs/method.md describes them. */
const known: Record<string, Record<string, string>> = {
  pennywise: {
    "sample 369": "ending alone",
    "sample 369, no sender": "ending alone",
    "sample 370": "ending alone",
    "sample 370, no sender": "ending alone",
    "sample 467, no sender": "link",
  },
};

const jvm = process.argv.includes("--jvm");
const models = process.argv.includes("--models");
const chosen: (Tool | GuardedTool)[] = jvm
  ? jvmTools.map((tool) => inContainer(tool))
  : models
    ? (await import("../src/tools/models.ts")).tools
    : tools;
for (const tool of chosen.filter(({ id }) => id in examples)) {
  // Our copy is made before it can be pinned.
  if (models && !lock.models.some(({ id, files }) => id === tool.id && files.length > 0)) {
    console.log(`${tool.label}: its hashes aren't pinned yet`);
    continue;
  }
  const list = await orWarn(`${tool.label}: its examples weren't run`, async () =>
    (examples[tool.id] ?? (async () => []))(),
  );
  if (list === null) continue;
  if (list.length === 0 || list.some(({ text }) => text === "")) {
    throw new Error(`${tool.id}: an example is missing`);
  }
  await tool.load?.();
  const wrong: string[] = [];
  let unread = 0;
  for (const { name, text, sender, expected, mayBeUnread } of list) {
    const reading = await readWith(tool, text, sender);
    if (mayBeUnread && reading.direction === "none" && reading.failed === undefined) {
      unread += 1;
      continue;
    }
    const differs = Object.entries(expected).filter(
      ([field, value]) => !agrees(reading, field, value),
    );
    if (differs.length > 0) wrong.push(`${name} (${differs.map(([field]) => field).join(", ")})`);
  }
  console.log(`${tool.label}: ${list.length - wrong.length} of ${list.length} as documented`);
  if (unread > 0) console.log(`  not read, which its documentation allows: ${unread}`);
  for (const name of wrong) console.log(`  differs: ${name}`);

  const asked = list
    .filter(({ abroad }) => !abroad)
    .flatMap((example) =>
      jvm && example.sender !== null
        ? [example, { ...example, name: `${example.name}, no sender`, sender: null }]
        : [example],
    );
  let changes = 0;
  for (const { form, pattern, ours, other = (found: string) => found } of swaps) {
    let tried = 0;
    const changed: string[] = [];
    let named = 0;
    for (const example of asked) {
      const before = await readSwapped(tool, example, pattern, other);
      if (before.found === 0) continue;
      tried += 1;
      const after = await readSwapped(tool, example, pattern, ours);
      if (before.rest === after.rest) {
        // An answer that the documentation gives for the example stays right.
        if (before.name === after.name || after.asDocumented) continue;
        // It gives our ID as the name, where it had the name of a shop or an app, or none.
        if (after.name?.startsWith("#")) {
          named += 1;
          continue;
        }
      }
      changed.push(example.name);
      if (process.argv.includes("--details"))
        for (const { rest, name } of [before, after])
          console.log(`    ${form}, ${example.name}: ${rest} ${name}`);
      if (!form.startsWith(known[tool.id]?.[example.name] ?? "-")) changes += 1;
    }
    const result = tried === 0 ? "no example has one" : `${changed.length} of ${tried} change`;
    const names = named > 0 ? `, ${named} now name our ID` : "";
    console.log(
      `  ${form}: ${result}${changed.length > 0 ? ` (${changed.join("; ")})` : ""}${names}`,
    );
  }
  // A model may read one of our values in another way. That is a finding, not a mistake of ours, and nobody has
  // promised what our own copy says.
  const promised = !models || tool.id === "altslate";
  if ((promised && wrong.length > 0) || (!models && changes > 0)) process.exitCode = 1;
  if ("close" in tool) await tool.close();
}

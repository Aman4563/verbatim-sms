/**
 * Run each JavaScript tool on the examples in its own files at the pinned revision, through our adapter.
 *
 * 1. Does the adapter give what the example says? This also shows that packing changed nothing.
 * 2. Is an example read the same way with our invented payment IDs, phone numbers and links in it?
 *
 * If a tool can't be downloaded, its examples are left out with a warning.
 *
 * Output names examples, not their text. The tools never see our messages here.
 *
 * Usage: node scripts/tool-examples.ts
 */
import { rupeesToPaise } from "../src/core/normalise.ts";
import type { ToolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { HELPLINE, ID_ENDINGS, INVENTED_ENDINGS, LINKS } from "../src/messages/values.ts";
import { type Tool, tools } from "../src/tools/registry.ts";
import { orWarn, toolSource } from "./tool-source.ts";

type Values = Partial<Pick<Reading, "direction" | "amountPaise" | "accountTail" | "counterparty">>;
interface Example {
  name: string;
  text: string;
  sender: string | null;
  /** What the example says that the answer is, in our words. Only the values it names. */
  expected: Values;
}

/** A string as TypeScript writes it: in single quotes with escapes, or in backticks without any. */
const literal = (code: string): string =>
  code.startsWith("`")
    ? code.slice(1, -1)
    : code.slice(1, -1).replace(/\\(.)/g, (_, char: string) => (char === "n" ? "\n" : char));
const STRING = String.raw`('(?:[^'\\]|\\.)*'|\`[^\`]*\`)`;

/** Its examples are tables in TypeScript. They are read as text, so none of its tests run. */
async function omoiExamples(): Promise<Example[]> {
  const { files } = await toolSource("omoi-sms-parser");
  const table = (path: string, pattern: string) => [
    ...(files.get(path) ?? "").matchAll(new RegExp(pattern, "g")),
  ];
  const paid = table(
    "test/parser.spec.ts",
    String.raw`body:\s*${STRING},\s*amountCents: ([\d_]+),\s*merchantRaw: (null|'[^']*')`,
  );
  const other = table(
    "src/corpus.ts",
    String.raw`body:\s*${STRING},(?:\s*//[^\n]*)?(?:\s*sender: '([^']*)',)?(?:\s*//[^\n]*)*\s*mustClassifyAs: '(\w+)'`,
  );
  return [
    ...paid.map(
      ([, body = "", amount = "", merchant = ""], i): Example => ({
        name: `payment ${i + 1}`,
        text: literal(body),
        sender: null,
        expected: {
          direction: "debit",
          amountPaise: Number(amount.replaceAll("_", "")),
          counterparty: merchant === "null" ? null : literal(merchant),
        },
      }),
    ),
    ...other.map(
      ([, body = "", sender, kind = ""], i): Example => ({
        name: `other ${i + 1}`,
        text: literal(body),
        sender: sender ?? null,
        // A sender that may not record anything gives none, whatever the text is.
        expected: {
          direction:
            sender === undefined && ["credit", "reversal"].includes(kind) ? "credit" : "none",
        },
      }),
    ),
  ];
}

async function indianBankExamples(): Promise<Example[]> {
  const { files } = await toolSource("indian-bank-sms-parser");
  return [...files]
    .filter(([path]) => /^tests\/fixtures\/.*\.json$/.test(path))
    .map(([path, json]) => {
      const { text, sender, expect } = JSON.parse(json) as {
        text: string;
        sender?: string;
        expect: Record<string, string | number | null>;
      };
      const expected: Values = { direction: (expect.direction as "debit" | undefined) ?? "none" };
      if (expect.amount_paise !== undefined) expected.amountPaise = Number(expect.amount_paise);
      if (expect.account !== undefined) expected.accountTail = expect.account as string | null;
      // Where it names no payee we fall back on the payment ID.
      const payee = expect.payee ?? expect.vpa;
      if (payee !== undefined) expected.counterparty = payee as string | null;
      return { name: path.replace("tests/fixtures/", ""), text, sender: sender ?? null, expected };
    });
}

async function smsledgerExamples(): Promise<Example[]> {
  const { files } = await toolSource("smsledger");
  return [...files]
    .filter(([path]) => /^corpus\/.*\.json$/.test(path))
    .flatMap(([path, json]) =>
      (
        JSON.parse(json) as {
          text: string;
          sender?: string;
          expected: {
            ok: boolean;
            type?: "debit" | "credit";
            amount?: number;
            accountLast4?: string;
            counterparty?: string;
          };
        }[]
      ).map(({ text, sender, expected: { ok, type, amount, accountLast4, counterparty } }, i) => ({
        name: `${path.replace("corpus/", "")} ${i + 1}`,
        text,
        sender: sender ?? null,
        expected: {
          // Some examples of a payment don't say which way it went.
          ...(ok && type === undefined ? {} : { direction: type ?? "none" }),
          ...(amount === undefined ? {} : { amountPaise: rupeesToPaise(amount) }),
          ...(accountLast4 === undefined ? {} : { accountTail: accountLast4 }),
          ...(counterparty === undefined ? {} : { counterparty }),
        } as Values,
      })),
    );
}

/** Its test messages aren't public. The readme has one example, and its amount there is the balance. */
async function transactionExamples(): Promise<Example[]> {
  const { files } = await toolSource("transaction-sms-parser");
  const text = /const sms =\s*'([^']+)'/.exec(files.get("README.md") ?? "")?.[1] ?? "";
  const expected: Values = { direction: "debit", amountPaise: 200000, accountTail: "3423" };
  return [{ name: "readme", text, sender: null, expected }];
}

async function readmeExample(name: string, pattern: RegExp, sender: string, expected: Values) {
  const text = pattern.exec((await toolSource(name)).files.get("README.md") ?? "")?.[1] ?? "";
  return { name: "readme", text, sender, expected };
}

const examples: Record<string, () => Promise<Example[]>> = {
  "transaction-sms-parser": transactionExamples,
  omoi: async () => [
    await readmeExample("omoi-sms-parser", /const body =\s*'([^']+)'/, "JD-HDFCBK-S", {
      direction: "debit",
      amountPaise: 67561,
    }),
    ...(await omoiExamples()),
  ],
  "indian-bank": async () => [
    await readmeExample("indian-bank-sms-parser", /```\n(Sent [^`]+)\n```/, "VM-HDFCBK", {
      direction: "debit",
      amountPaise: 125050,
      accountTail: "1001",
    }),
    ...(await indianBankExamples()),
  ],
  smsledger: async () => [
    await readmeExample("smsledger", /parseSms\(\s*'([^']+)'/, "AX-ICICIT-S", {
      direction: "debit",
      amountPaise: 25000,
      accountTail: "123",
      counterparty: "SWIGGY",
    }),
    ...(await smsledgerExamples()),
  ],
};

/** One kind of value, what we write in its place, and what to compare it with if not the example itself. */
interface Swap {
  form: string;
  pattern: RegExp;
  ours: (found: string) => string;
  other?: (found: string) => string;
}
// Some alerts write "spent@" or "withdrawn@" before a place. That is no payment ID.
const PAYMENT_ID =
  /(?<![\w.-])(?!(?:spent|withdrawn)@)[A-Za-z0-9][\w.-]*@[A-Za-z]{2,}\b(?!\.[a-z])/g;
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
  { text, sender }: Example,
  pattern: RegExp,
  by: (found: string) => string,
) {
  const values: string[] = [];
  const swap = (part: string) =>
    part.replace(pattern, (found) => {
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
    name = name?.replace(value.toLowerCase(), "#") ?? null;
  }
  return { found: values.length, reading: JSON.stringify({ ...reading, counterparty: name }) };
}

for (const tool of tools.filter(({ id }) => id in examples)) {
  const list = await orWarn(`${tool.label}: its examples weren't run`, async () =>
    (examples[tool.id] ?? (async () => []))(),
  );
  if (list === null) continue;
  if (list.some(({ text }) => text === "")) throw new Error(`${tool.id}: an example is missing`);
  const wrong: string[] = [];
  for (const { name, text, sender, expected } of list) {
    const reading = await readWith(tool, text, sender);
    const differs = Object.entries(expected).filter(
      ([field, value]) => reading[field as keyof Values] !== value,
    );
    if (differs.length > 0) wrong.push(`${name} (${differs.map(([field]) => field).join(", ")})`);
  }
  console.log(`${tool.label}: ${list.length - wrong.length} of ${list.length} as documented`);
  for (const name of wrong) console.log(`  differs: ${name}`);

  let changes = 0;
  for (const { form, pattern, ours, other = (found: string) => found } of swaps) {
    let tried = 0;
    const changed: string[] = [];
    for (const example of list) {
      const before = await readSwapped(tool, example, pattern, other);
      if (before.found === 0) continue;
      tried += 1;
      const after = await readSwapped(tool, example, pattern, ours);
      if (before.reading !== after.reading) changed.push(example.name);
    }
    changes += changed.length;
    const result = tried === 0 ? "no example has one" : `${changed.length} of ${tried} change`;
    console.log(`  ${form}: ${result}${changed.length > 0 ? ` (${changed.join("; ")})` : ""}`);
  }
  if (wrong.length > 0 || changes > 0) process.exitCode = 1;
}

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
import { readFileSync } from "node:fs";
import { rupeesToPaise } from "../src/core/normalise.ts";
import type { ToolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { HELPLINE, ID_ENDINGS, INVENTED_ENDINGS, LINKS } from "../src/messages/values.ts";
import type { GuardedTool } from "../src/tools/guard.ts";
import { inContainer, jvmTools } from "../src/tools/jvm.ts";
import { type Tool, tools } from "../src/tools/registry.ts";
import { orWarn, toolSource } from "./tool-source.ts";

type Values = Partial<Pick<Reading, "direction" | "amountPaise" | "accountTail" | "counterparty">>;
interface Example {
  name: string;
  text: string;
  sender: string | null;
  /** What the example says that the answer is, in our words. Only the values it names. */
  expected: Values;
  /** Set if it is in another currency. Our values are only for messages from Indian banks. */
  abroad?: true;
  /** Set if the documentation allows that the tool doesn't read it. */
  mayBeUnread?: true;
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

/**
 * Every message in its table of samples, and what its author's own code made of it: the type, amount, name,
 * account, balance, bank and currency, split by "|".
 */
async function pennyWiseExamples(): Promise<Example[]> {
  const { files } = await toolSource("PennyWise");
  const table = files.get("parser-core/src/test/resources/ios-parity.tsv") ?? "";
  const plain = (cell = "") =>
    cell.replace(/\\([\\tnr])/g, (_, c: string) => ({ t: "\t", n: "\n", r: "\r" })[c] ?? c);
  const directions: Record<string, Reading["direction"]> = {
    INCOME: "credit",
    EXPENSE: "debit",
    CREDIT: "debit",
    INVESTMENT: "debit",
    BALANCE_UPDATE: "none",
    NONE: "none",
  };
  return table
    .split("\n")
    .filter((line) => line !== "")
    .map((line, i) => {
      const [sender = "", text = "", result = ""] = line.split("\t").map(plain);
      const [type = "", amount, name, account, , , currency] = result.split("|");
      const direction = directions[type];
      const expected: Values = {
        // A transfer has no direction of its own. tests/docker/jvm.test.ts looks at those.
        ...(direction === undefined ? {} : { direction }),
        ...(direction === "none"
          ? {}
          : {
              amountPaise: rupeesToPaise(amount),
              accountTail: account === "null" ? null : (account ?? null),
              counterparty: name === "null" ? null : (name ?? null),
            }),
      };
      const abroad = !["INR", undefined].includes(currency);
      // The table rounds currencies with three decimals and has names that end in a space. We only score
      // rupees, so for the others the direction is enough.
      if (abroad) {
        delete expected.amountPaise;
        delete expected.accountTail;
        delete expected.counterparty;
      }
      return { name: `sample ${i + 1}`, text, sender, expected, ...(abroad ? { abroad } : {}) };
    });
}

/** The readme, the samples inside its rule files, and its table of messages. */
async function txnparseExamples(): Promise<Example[]> {
  const { files } = await toolSource("txnparse");
  const directions = { DEBIT: "debit", CREDIT: "credit" } as const;
  interface Sample {
    sms: string;
    sender?: string;
    expected: { type: "DEBIT" | "CREDIT"; amount: string; account?: string; merchant?: string };
  }
  const samples = [...files]
    .filter(([path]) => /\/rules\/\w+\.json$/.test(path))
    .flatMap(([path, json]) => {
      const rule = JSON.parse(json) as { senders: string[]; samples: Sample[] };
      return rule.samples.map(({ sms, sender, expected }, i): Example => {
        const { type, amount, account, merchant } = expected;
        return {
          name: `${path.replace(/^.*\//, "")} ${i + 1}`,
          text: sms,
          sender: sender ?? rule.senders[0] ?? null,
          expected: {
            direction: directions[type],
            amountPaise: rupeesToPaise(amount),
            ...(account === undefined ? {} : { accountTail: account }),
            ...(merchant === undefined ? {} : { counterparty: merchant }),
          },
        };
      });
    });
  const { cases } = JSON.parse(
    files.get("src/test/resources/corpus/bank-sms-samples.json") ?? "",
  ) as {
    cases: {
      id: string;
      sender: string | null;
      sms: string;
      expected: { classification: string; amount: string | null; account_last4: string | null };
    }[];
  };
  // Its own test looks at three classes. It lets the tool leave out payments. For the others, such as "refund"
  // or "pending", nothing says what the tool should answer.
  const settled = cases.filter(({ expected }) =>
    ["debit", "credit", "ignore"].includes(expected.classification),
  );
  const table = settled.map(({ id, sender, sms, expected }): Example => {
    const { classification, amount } = expected;
    const paid = classification === "debit" || classification === "credit";
    return {
      name: id,
      text: sms,
      sender,
      expected: paid
        ? {
            direction: classification,
            ...(amount === null ? {} : { amountPaise: rupeesToPaise(amount) }),
          }
        : { direction: "none" },
      ...(paid ? { mayBeUnread: true } : {}),
    };
  });
  return [...samples, ...table];
}

/** The examples on the card of altslate small: a message, and below it the answer as Python prints it. */
async function altslateExamples(): Promise<Example[]> {
  const { LOCKED, modelFile } = await import("../src/tools/models.ts");
  const model = LOCKED.find(({ id }) => id === "altslate");
  if (model === undefined) throw new Error("the model isn't pinned");
  const card = readFileSync(await modelFile(model, "README.md"), "utf8");
  // One stands in its code, with the answer as a comment over two lines. The others are listed below that.
  const inCode = [...card.matchAll(/^parse\("(.+)"\)\n# (\{.*(?:\n# .*)*\})$/gm)];
  const listed = [...card.matchAll(/^(\S.*)\n {2}(\{'type': .*\})$/gm)];
  if (inCode.length !== 1 || listed.length !== 5) throw new Error("the card has another form");
  return [...inCode, ...listed].map(([, text = "", answer = ""], i) => {
    const { type, amount, account, counterparty } = JSON.parse(
      answer.replaceAll("\n#", " ").replaceAll("'", '"'),
    );
    return {
      name: `card ${i + 1}`,
      text,
      sender: null,
      expected: {
        direction: type,
        amountPaise: rupeesToPaise(amount),
        accountTail: account ?? null,
        counterparty: counterparty ?? null,
      },
    };
  });
}

const examples: Record<string, () => Promise<Example[]>> = {
  altslate: altslateExamples,
  "altslate-shrunk": altslateExamples,
  pennywise: pennyWiseExamples,
  txnparse: async () => [
    await readmeExample("txnparse", /"(Sent Rs\.[^"]+)"/, "VM-HDFCBK", {
      direction: "debit",
      amountPaise: 25000,
      accountTail: "1234",
      counterparty: "SWIGGY",
    }),
    ...(await txnparseExamples()),
  ],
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
const chosen: (Tool | GuardedTool)[] = jvm
  ? jvmTools.map((tool) => inContainer(tool))
  : process.argv.includes("--models")
    ? (await import("../src/tools/models.ts")).tools
    : tools;
for (const tool of chosen.filter(({ id }) => id in examples)) {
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
  if (wrong.length > 0 || changes > 0) process.exitCode = 1;
  if ("close" in tool) await tool.close();
}

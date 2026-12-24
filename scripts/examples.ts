/** The examples in the tools' own files at their pinned revisions, with the answers that those files give. */
import { readFileSync } from "node:fs";
import { rupeesToPaise } from "../src/core/normalise.ts";
import type { Reading } from "../src/core/types.ts";
import { toolSource } from "./tool-source.ts";

export type Values = Partial<
  Pick<Reading, "direction" | "amountPaise" | "accountTail" | "counterparty">
>;
export interface Example {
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

/** Every example message in the files of three tools, also those that say nothing about the answer. */
export async function publishedTexts(): Promise<string[]> {
  const { files } = await toolSource("omoi-sms-parser");
  const bodies = ["test/parser.spec.ts", "src/corpus.ts"].flatMap((path) =>
    [...(files.get(path) ?? "").matchAll(new RegExp(String.raw`body:\s*${STRING}`, "g"))].map(
      ([, body = ""]) => literal(body),
    ),
  );
  const others = [...(await indianBankExamples()), ...(await smsledgerExamples())];
  return [...new Set([...bodies, ...others.map(({ text }) => text)])];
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

export const examples: Record<string, () => Promise<Example[]>> = {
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

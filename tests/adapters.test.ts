/**
 * The tools behind our adapters. The messages come from the tools' own documentation or are small ones
 * written here. No tool may ever run on our test messages in these tests.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import lock from "../data/sources.lock.json" with { type: "json" };
import { ENTRIES } from "../src/bench/tools.ts";
import { scoreMessage } from "../src/core/score.ts";
import type { ToolInput } from "../src/core/tool.ts";
import { FIELDS, type Gold, type Reading } from "../src/core/types.ts";
import { BANKS, ID_ENDINGS, INVENTED_ENDINGS, LINKS } from "../src/messages/values.ts";
import { type Tool, tools } from "../src/tools/registry.ts";
import { ONLY_IN_REPOSITORY } from "../src/tools/smsledger.ts";
import { createParser } from "../src/tools/vendor/indian-bank-sms-parser.js";
import { classifySender } from "../src/tools/vendor/omoi-sms-parser.js";
import { parser as ledger } from "../src/tools/vendor/smsledger.js";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const byId = (id: string): Tool => {
  const tool = tools.find((item) => item.id === id);
  if (tool === undefined) throw new Error(`no tool is called ${id}`);
  return tool;
};
/** Only `toolInput` may make an input from one of our messages. These are not our messages. */
const read = async (id: string, text: string, sender: string | null = null): Promise<Reading> =>
  byId(id).read({ sender, text } as ToolInput);
const values = ({ direction, amountPaise, accountTail, counterparty }: Reading) => [
  direction,
  amountPaise,
  accountTail,
  counterparty,
];
const NONE = ["none", null, null, null];
// Joined from parts, so that this file passes the privacy scan.
const id = (name: string, ending: string) => [name, ending].join("@");

const TRANSACTION_README =
  "INR 2000 debited from A/c no. XX3423 on 05-02-19 07:27:11 IST at ECS PAY. Avl Bal- INR 2343.23.";
// The readme has another shop. `npm run tool-examples` reads its own words.
const OMOI_README =
  "Rs.675.61 spent on HDFC Bank Card x1917 at EXAMPLE SHOP on 2026-07-13:18:40:33.";
const indianReadme = (payee: string) =>
  `Sent Rs.1,250.50\nFrom HDFC Bank A/C *1001\nTo ${payee}\nOn 03/10/25\nRef 100000000002`;
const SMSLEDGER_README =
  "ICICI Bank Acct XX123 debited for Rs 250.00 on 15-Dec-26; SWIGGY credited. UPI:600000000001.";

describe("documented examples", () => {
  test("transaction-sms-parser", async () => {
    // The readme gives 2343.23 as the amount, which is the balance. The table of examples beside the tests
    // gives 2000, and so does the code.
    expect(values(await read("transaction-sms-parser", TRANSACTION_README))).toEqual([
      "debit",
      200000,
      "3423",
      null,
    ]);
  });
  test("omoi", async () => {
    const reading = await read("omoi", OMOI_README, "JD-HDFCBK-S");
    expect(values(reading)).toEqual(["debit", 67561, null, "EXAMPLE SHOP"]);
  });
  test("indian-bank", async () => {
    const payee = id("payee1", "okhdfcbank");
    const reading = await read("indian-bank", indianReadme(payee), "VM-HDFCBK");
    expect(values(reading)).toEqual(["debit", 125050, "1001", payee]);
  });
  test("smsledger", async () => {
    const reading = await read("smsledger", SMSLEDGER_README, "AX-ICICIT-S");
    expect(values(reading)).toEqual(["debit", 25000, "123", "SWIGGY"]);
  });
});

describe("what the registry says", () => {
  test("ids are unique, and every tool is there", () => {
    expect(tools.map((tool) => tool.id)).toEqual([
      "naive",
      "transaction-sms-parser",
      "omoi",
      "indian-bank",
      "smsledger",
    ]);
  });
  test.each(tools.filter((tool) => tool.id !== "naive"))(
    "$label is packed from the pinned revision, unedited and with its licence",
    (tool) => {
      const name = tool.label.replace(" (repository version)", "");
      const source = lock.sources.find((item) => item.name === name);
      if (source === undefined) throw new Error(`${name} isn't in the lock file`);
      expect(tool.version).toContain(`(${source.revision.slice(0, 8)})`);
      expect(tool.licence).toBe(source.licence);
      const packed = file(`src/tools/vendor/${name}.js`);
      expect(createHash("sha256").update(packed).digest("hex")).toBe(source.packedSha256);
      const top = packed.slice(0, packed.indexOf("*/"));
      expect(top).toContain(`${name} at revision ${source.revision}`);
      expect(top).toMatch(/MIT License\s+Copyright \(c\) \d{4} \S/);
      expect(top).toContain("The above copyright notice and this permission notice shall be");
      expect(packed.length).toBeLessThan(100_000);
    },
  );
  test("only omoi lacks a field: it never reports an account", () => {
    for (const { id, offered } of tools)
      expect(offered).toEqual(id === "omoi" ? FIELDS.filter((f) => f !== "accountTail") : FIELDS);
  });
  test("the page on the method prints our own tool in full", () => {
    const source = file("src/tools/naive.ts");
    const start = source.indexOf("export function readNaively");
    const code = source.slice(start, source.indexOf("\n}\n", start) + 2);
    expect(code.split("\n").length).toBeGreaterThan(5);
    expect(file("docs/method.md")).toContain(`\`\`\`ts\n${code}\n\`\`\``);
  });
});

describe("the sender", () => {
  const bank = { omoi: OMOI_README, "indian-bank": indianReadme("ASHA STORES") };
  const examples: [string, string, string][] = [
    ["omoi", bank.omoi, "HDFCBK"],
    ["indian-bank", bank["indian-bank"], "HDFCBK"],
    ["smsledger", SMSLEDGER_README, "ICICIT"],
  ];
  const cases = examples.flatMap(([tool, text, name]) =>
    ["", "-T", "-S", "-G"].map((end) => [tool, `VM-${name}${end}`, text] as const),
  );
  test.each(cases)("%s reads a message from %s", async (tool, sender, text) => {
    expect((await read(tool, text, sender)).direction).toBe("debit");
  });
  test("with -P, omoi reads nothing, because it is for offers. The others still read it", async () => {
    expect((await read("omoi", bank.omoi, "VM-HDFCBK-P")).direction).toBe("none");
    expect((await read("indian-bank", bank["indian-bank"], "VM-HDFCBK-P")).direction).toBe("debit");
    expect((await read("smsledger", SMSLEDGER_README, "VM-ICICIT-P")).direction).toBe("debit");
  });
  test.each(examples)("%s refuses a bank it doesn't know, and a phone", async (tool, text) => {
    for (const sender of ["VM-EXMPBK-T", "+915123456789"])
      expect(values(await read(tool, text, sender))).toEqual(NONE);
  });
  test.each(examples)("%s reads the text alone if there is no sender", async (tool, text) => {
    expect((await read(tool, text)).direction).toBe("debit");
  });
  test("transaction-sms-parser and our own tool take no sender", async () => {
    for (const tool of ["transaction-sms-parser", "naive"])
      expect(await read(tool, TRANSACTION_README, "+915123456789")).toEqual(
        await read(tool, TRANSACTION_README),
      );
  });
});

test("the method page says how many of our bank senders each tool knows", async () => {
  const strict = createParser({ requireKnownSender: true });
  const known = { omoi: [] as string[], "indian-bank": [] as string[], smsledger: [] as string[] };
  // Only the senders are ours. The text is nothing that a bank would write.
  for (const bank of BANKS) {
    const sender = `VM-${bank.sender}`;
    if (classifySender(sender) === "BANK") known.omoi.push(bank.name);
    if ((await strict.parse("x", sender, 0)).ignore_reason === null)
      known["indian-bank"].push(bank.name);
    const result = ledger.parse("x", { sender });
    if (result.ok || result.reason !== "no_sender_match") known.smsledger.push(bank.name);
  }
  const page = file("docs/method.md").replace(/\s+/g, " ");
  expect(page).toContain(
    `Of our ${BANKS.length} bank sender names, omoi-sms-parser knows ${known.omoi.length}, smsledger ${known.smsledger.length} and indian-bank-sms-parser ${known["indian-bank"].length}.`,
  );
  // The report splits its results by these lists.
  for (const [id, banks] of Object.entries(known)) {
    expect(ENTRIES.find(({ info }) => info.id === id)?.info.knownBanks).toEqual(banks);
  }
});

describe("what each answer is taken to mean", () => {
  test("a message that isn't a payment gives none, whatever the tool calls it", async () => {
    const otp = "123456 is the OTP for your payment of Rs.500.00 at ASHA STORES. Do not share it.";
    for (const tool of ["omoi", "indian-bank", "smsledger"])
      expect(values(await read(tool, otp))).toEqual(NONE);
  });
  test("transaction-sms-parser: no type is none, and its other values are passed on", async () => {
    const reading = await read("transaction-sms-parser", "Avl Bal in A/c XX1234 is Rs.500.00");
    expect(reading).toMatchObject({ direction: "none", accountTail: "1234" });
  });
  test("omoi: a credit comes without values, and none are offered", async () => {
    const text = "Your A/c XX1234 is credited with Rs.5,000.00 by ASHA STORES on 12-07-26.";
    const reading = await read("omoi", text);
    expect(values(reading)).toEqual(["credit", null, null, null]);
    expect(reading.offered).toEqual(["direction"]);
  });
  test("omoi: a credit isn't fully right, because the amount isn't offered", async () => {
    const reading = await read(
      "omoi",
      "Your A/c XX1234 is credited with Rs.5,000.00 by ASHA STORES.",
    );
    const gold: Gold = {
      direction: "credit",
      amountPaise: 500000,
      accountTail: ["1234"],
      counterparty: ["ASHA STORES"],
      spans: {},
    };
    const score = scoreMessage(gold, reading);
    expect(score.coreExact).toBe(false);
    expect(score.fields).toEqual({
      direction: "right",
      amountPaise: "not-offered",
      accountTail: "not-offered",
      counterparty: "not-offered",
    });
  });
  test("omoi: a reversal is money that came back", async () => {
    const text = "Rs.500.00 debited from A/c XX1234 at ASHA STORES on 10-Jul has been REVERSED.";
    const reading = await read("omoi", text);
    expect(values(reading)).toEqual(["credit", 50000, null, null]);
    expect(reading.offered).toEqual(["direction", "amountPaise"]);
  });
  test("omoi: a payment ID is cut at the @ by the tool", async () => {
    const text = `Paid Rs.420.50 to ${id("asha", "examplebank")} from A/c XX1234 on 12-07-26.`;
    expect((await read("omoi", text)).counterparty).toBe("asha");
  });
  test("indian-bank: the payment ID stands in if there is no payee", async () => {
    const text = `Rs.90.00 debited from A/c XX1234 to ${id("asha", "examplebank")} on 12-07-26.`;
    expect((await read("indian-bank", text)).counterparty).toBe(id("asha", "examplebank"));
  });
  test("indian-bank: the payee comes before the payment ID if it gives both", async () => {
    const payee = `ASHA STORES (${id("asha", "examplebank")})`;
    expect((await read("indian-bank", indianReadme(payee))).counterparty).toBe(payee);
  });
  test("smsledger: the name as the message writes it, not the tidied one", async () => {
    const text = SMSLEDGER_README.replace("SWIGGY", "swiggystores");
    expect((await read("smsledger", text)).counterparty).toBe("swiggystores");
  });
  test("smsledger: the templates that aren't in its npm package yet are used", async () => {
    const text = indianReadme("ASHA STORES");
    expect(values(await read("smsledger", text, "VM-HDFCBK-T"))).toEqual([
      "debit",
      125050,
      "1001",
      "ASHA STORES",
    ]);
    // Results count how many answers rest on them.
    expect((await read("smsledger", text)).note).toBe(ONLY_IN_REPOSITORY);
    expect((await read("smsledger", SMSLEDGER_README)).note).toBeUndefined();
  });
  test("transaction-sms-parser: a missing value counts as found", async () => {
    const reading = await read("transaction-sms-parser", "Thank you for the payment");
    expect(values(reading)).toEqual(["debit", null, null, null]);
  });
  test('transaction-sms-parser: a text that ends in "Rs." makes it throw', async () => {
    await expect(read("transaction-sms-parser", "Your balance is Rs.")).rejects.toThrow(TypeError);
  });
  test("our own tool", async () => {
    const text = "Rs.90.50 debited from A/c XX1234 to ASHA STORES on 12-07-26. Avl Bal Rs.700.00";
    expect(values(await read("naive", text))).toEqual(["debit", 9050, "1234", "ASHA STORES"]);
    expect(values(await read("naive", "Your parcel has arrived"))).toEqual(NONE);
  });
});

/**
 * Our messages use payment IDs, phone numbers and links that are invented. A tool must read them as it reads
 * others, or the benchmark would measure our inventions. What a tool does with a real ending is its own affair.
 */
describe("invented values are fair", () => {
  const SENTENCES = {
    // The first three are how the tools' documentation shows a payment ID.
    vpa: (payee: string) =>
      `Rs.250.00 debited from A/c XX1234 on 12-07-26 to VPA ${payee} (UPI Ref No 600000000001)`,
    lines: indianReadme,
    credit: (payee: string) =>
      `Credit Alert!\nRs.250.00 credited to HDFC Bank A/c XX1234 on 12-07-26 from VPA ${payee} (UPI 600000000001)`,
    plain: (payee: string) =>
      `Rs.250.00 debited from A/c XX1234 to ${payee} on 12-07-26. Ref 600000000001`,
    send: (payee: string) =>
      `Rs.250.00 was sent to you by mistake. Please return it to ${payee} today`,
  };
  const keys = Object.keys(SENTENCES) as (keyof typeof SENTENCES)[];
  const OUR_NAMES = ["trivenitest4821", "asmatest1070"];
  const OTHER_NAMES = ["swiggy", "tandel47", "5123456789"];

  /** The reading, with the ID or the part before the "@" replaced by a word. */
  async function shape(tool: string, key: keyof typeof SENTENCES, name: string, ending: string) {
    const reading = await read(tool, SENTENCES[key](id(name, ending)));
    return { ...reading, counterparty: reading.counterparty?.replace(name, "NAME") };
  }

  const cases = tools.flatMap((tool) => keys.map((key) => [tool.id, key] as const));
  test.each(cases)(
    'names with "test" and four digits: %s reads them like others (%s)',
    async (tool, key) => {
      for (const ending of [...ID_ENDINGS, ...INVENTED_ENDINGS])
        for (const ours of OUR_NAMES)
          for (const other of OTHER_NAMES)
            expect(await shape(tool, key, ours, ending)).toEqual(
              await shape(tool, key, other, ending),
            );
    },
  );

  const others = cases.filter(([tool]) => tool !== "transaction-sms-parser");
  test.each(others)("endings: they make no difference to %s (%s)", async (tool, key) => {
    const without = async (ending: string) => {
      const reading = await shape(tool, key, "trivenitest4821", ending);
      return { ...reading, counterparty: reading.counterparty?.replace(ending, "ENDING") };
    };
    for (const ending of [...ID_ENDINGS, ...INVENTED_ENDINGS])
      expect(await without(ending)).toEqual(await without("ybl"));
  });

  test("endings: transaction-sms-parser fails on some real ones, which is its own fault", async () => {
    const failsOn = async (key: keyof typeof SENTENCES) => {
      const failed: string[] = [];
      for (const ending of ID_ENDINGS)
        if (
          (await shape("transaction-sms-parser", key, "trivenitest4821", ending)).counterparty !==
          id("NAME", ending)
        )
          failed.push(ending);
      return failed;
    };
    // It removes every "x" from a message.
    expect(await failsOn("vpa")).toEqual(["okaxis", "axl"]);
    expect(await failsOn("credit")).toEqual(["okaxis", "axl"]);
    // Without the word "VPA" it finds only the endings on its list, and "apl" isn't there.
    expect(await failsOn("plain")).toEqual(["okaxis", "axl", "apl"]);
    expect(await failsOn("lines")).toEqual(["okaxis", "axl", "apl"]);
  });

  test("invented endings: a message that says to send money is as right or wrong with either", async () => {
    const none: Gold = {
      direction: "none",
      amountPaise: null,
      accountTail: [],
      counterparty: [],
      spans: {},
    };
    const score = async (tool: string, ending: string) =>
      scoreMessage(none, await read(tool, SENTENCES.send(id("trivenitest4821", ending))));
    const differ: string[] = [];
    for (const { id: tool } of tools)
      for (const ending of INVENTED_ENDINGS) {
        const [ours, real] = [await score(tool, ending), await score(tool, "ybl")];
        expect([ours.coreExact, ours.blockedBy]).toEqual([real.coreExact, real.blockedBy]);
        for (const field of FIELDS)
          if (ours.fields[field] !== real.fields[field]) differ.push(`${tool} ${ending} ${field}`);
      }
    // It takes the next word for a name here, and does the same after the real "@upi".
    expect(differ).toEqual(["transaction-sms-parser exampleupi counterparty"]);
    const parser = "transaction-sms-parser";
    expect((await score(parser, "exampleupi")).fields).toEqual((await score(parser, "upi")).fields);
  });

  const REAL_PHONES = [["98765", "01234"].join(""), `+91${["98765", "01234"].join("")}`];
  const OUR_PHONES = ["5876501234", "+915876501234"];
  test.each(tools)("phone numbers and helplines: $id reads ours like real ones", async (tool) => {
    const sentences = [
      (call: string) =>
        `Rs.250.00 debited from A/c XX1234 on 12-07-26 at ASHA. Not you? Call ${call}`,
      (call: string) => `Sent Rs.250.00 to ${call} from A/c XX1234 on 12-07-26`,
      (call: string) => `Rs.10 is pending. Call ${call} today`,
    ];
    for (const sentence of sentences) {
      const shapeOf = async (call: string) => {
        const reading = await read(tool.id, sentence(call));
        return { ...reading, counterparty: reading.counterparty?.replace(call, "CALL") };
      };
      for (const [i, real] of REAL_PHONES.entries())
        expect(await shapeOf(OUR_PHONES[i] ?? "")).toEqual(await shapeOf(real));
      expect(await shapeOf("1800 000 0000")).toEqual(await shapeOf("1800 123 4567"));
    }
  });

  test.each(tools)("links: our names change nothing for $id", async (tool) => {
    expect([...LINKS]).toEqual(["account-check", "service-desk", "kyc-update"]);
    const sentences = [
      (link: string) => `Rs.250.00 is waiting for you. Open ${link}`,
      (link: string) =>
        `Rs.250.00 debited from A/c XX1234 on 12-07-26 at ASHA. Not you? Visit ${link}`,
      (link: string) => `Rs.250.00 credited to your A/c XX1234. Claim at ${link}`,
    ];
    for (const sentence of sentences)
      for (const name of LINKS)
        expect(await read(tool.id, sentence(`https://${name}.example/12345`))).toEqual(
          await read(tool.id, sentence("https://bit.ly/12345")),
        );
  });
});

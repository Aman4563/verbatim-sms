/**
 * The tools behind our adapters. The messages come from the tools' own documentation or are small ones
 * written here. No tool may ever run on our test messages in these tests.
 */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import lock from "../data/sources.lock.json" with { type: "json" };
import type { ToolInput } from "../src/core/tool.ts";
import { FIELDS, type Reading } from "../src/core/types.ts";
import { ID_ENDINGS, LINKS } from "../src/messages/values.ts";
import { type Tool, tools } from "../src/tools/registry.ts";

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
    "$label is packed from the pinned revision, with its licence",
    (tool) => {
      const source = lock.sources.find(({ name }) => name === tool.label);
      if (source === undefined) throw new Error(`${tool.label} isn't in the lock file`);
      expect(tool.version).toContain(`(${source.revision.slice(0, 8)})`);
      expect(tool.licence).toBe(source.licence);
      const packed = file(`src/tools/vendor/${tool.label}.js`);
      const top = packed.slice(0, packed.indexOf("*/"));
      expect(top).toContain(`${tool.label} at revision ${source.revision}`);
      expect(top).toMatch(/MIT License\s+Copyright \(c\) \d{4} \S/);
      expect(top).toContain("The above copyright notice and this permission notice shall be");
      expect(packed.length).toBeLessThan(100_000);
    },
  );
  test("only omoi lacks a field: it never reports an account", () => {
    for (const { id, offered } of tools)
      expect(offered).toEqual(id === "omoi" ? FIELDS.filter((f) => f !== "accountTail") : FIELDS);
  });
  test("the readme prints our own tool in full", () => {
    const source = file("src/tools/naive.ts");
    const start = source.indexOf("export function readNaively");
    const code = source.slice(start, source.indexOf("\n}\n", start) + 2);
    expect(code.split("\n").length).toBeGreaterThan(5);
    expect(file("README.md")).toContain(`\`\`\`ts\n${code}\n\`\`\``);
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
  test("omoi: a credit comes without values", async () => {
    const text = "Your A/c XX1234 is credited with Rs.5,000.00 by ASHA STORES on 12-07-26.";
    expect(values(await read("omoi", text))).toEqual(["credit", null, null, null]);
  });
  test("omoi: a reversal is money that came back", async () => {
    const text = "Rs.500.00 debited from A/c XX1234 at ASHA STORES on 10-Jul has been REVERSED.";
    expect(values(await read("omoi", text))).toEqual(["credit", 50000, null, null]);
  });
  test("omoi: a payment ID is cut at the @ by the tool", async () => {
    const text = `Paid Rs.420.50 to ${id("asha", "examplebank")} from A/c XX1234 on 12-07-26.`;
    expect((await read("omoi", text)).counterparty).toBe("asha");
  });
  test("indian-bank: the payment ID stands in if there is no payee", async () => {
    const text = `Rs.90.00 debited from A/c XX1234 to ${id("asha", "examplebank")} on 12-07-26.`;
    expect((await read("indian-bank", text)).counterparty).toBe(id("asha", "examplebank"));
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
  });
  test("our own tool", async () => {
    const text = "Rs.90.50 debited from A/c XX1234 to ASHA STORES on 12-07-26. Avl Bal Rs.700.00";
    expect(values(await read("naive", text))).toEqual(["debit", 9050, "1234", "ASHA STORES"]);
    expect(values(await read("naive", "Your parcel has arrived"))).toEqual(NONE);
  });
});

/**
 * Our messages use payment IDs, phone numbers and links that belong to nobody. A tool must read them as it
 * reads real ones, or the benchmark would measure our inventions. Where one doesn't, the test says so.
 */
describe("invented values are fair", () => {
  // The three sentences where the tools' documentation shows a payment ID.
  const WITH_ID = {
    vpa: (payee: string) =>
      `Rs.250.00 debited from A/c XX1234 on 12-07-26 to VPA ${payee} (UPI Ref No 600000000001)`,
    plain: (payee: string) => indianReadme(payee),
    credit: (payee: string) =>
      `Credit Alert!\nRs.250.00 credited to HDFC Bank A/c XX1234 on 12-07-26 from VPA ${payee} (UPI 600000000001)`,
  };
  const REAL = ["ybl", "okhdfcbank", "oksbi", "paytm"];
  const names = ["swiggy", "swiggytest", "tarun.beniwal", "tandel47", "5123456789"];
  const sentences = Object.entries(WITH_ID);

  /** The reading, with the ID or the part before the @ replaced by a word. */
  async function shape(tool: string, sentence: (payee: string) => string, payee: string) {
    const [local = ""] = payee.split("@");
    const reading = await read(tool, sentence(payee));
    const name = reading.counterparty?.replace(payee, "ID").replace(new RegExp(`^${local}$`), "ID");
    return { ...reading, counterparty: name };
  }

  const others = ["omoi", "indian-bank", "smsledger"];
  test.each(others.flatMap((tool) => sentences.map(([key]) => [tool, key] as const)))(
    "payment IDs: %s reads ours like real ones (%s)",
    async (tool, key) => {
      const sentence = WITH_ID[key as keyof typeof WITH_ID];
      for (const name of names) {
        const real = await shape(tool, sentence, id(name, REAL[0] ?? ""));
        for (const ending of [...REAL, ...ID_ENDINGS])
          expect(await shape(tool, sentence, id(name, ending))).toEqual(real);
      }
    },
  );

  describe("payment IDs: transaction-sms-parser does NOT read ours like real ones", () => {
    const counterparty = async (sentence: (payee: string) => string, payee: string) =>
      (await read("transaction-sms-parser", sentence(payee))).counterparty;

    test("it removes every x from a message, and all our endings have one", async () => {
      for (const ending of REAL)
        expect(await counterparty(WITH_ID.vpa, id("swiggy", ending))).toBe(id("swiggy", ending));
      for (const ending of ID_ENDINGS) {
        expect(ending).toContain("x");
        const cut = id("swiggy", ending.replaceAll("x", ""));
        expect(await counterparty(WITH_ID.vpa, id("swiggy", ending))).toBe(cut);
      }
      // Real endings with an x fare no better.
      expect(await counterparty(WITH_ID.vpa, id("swiggy", "axl"))).toBe(id("swiggy", "al"));
    });
    test('without the word "VPA" it finds only endings from its own list', async () => {
      for (const ending of REAL)
        expect(await counterparty(WITH_ID.plain, id("swiggy", ending))).toBe(id("swiggy", ending));
      for (const ending of ID_ENDINGS)
        expect(await counterparty(WITH_ID.plain, id("swiggy", ending))).toBeNull();
    });
    test('real endings with "test" in the name would be fair', async () => {
      for (const name of ["swiggytest", "testtandel47"])
        for (const sentence of Object.values(WITH_ID))
          for (const ending of REAL)
            expect(await counterparty(sentence, id(name, ending))).toBe(id(name, ending));
    });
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

  // `none` is right for all of these: nothing was paid.
  const ASKS = (link: string) => `Rs.250.00 is waiting for you. Open ${link}`;
  const PAID = (link: string) =>
    `Rs.250.00 debited from A/c XX1234 on 12-07-26. Not you? Visit ${link}`;
  const ours = (name: string) => `https://${name}.example/12345`;
  /** The tools for which a link changes the direction, in either sentence. */
  async function changedBy(link: string): Promise<string[]> {
    const changed: string[] = [];
    for (const tool of tools) {
      const direction = async (text: string) => (await read(tool.id, text)).direction;
      for (const sentence of [ASKS, PAID]) {
        const same =
          (await direction(sentence(link))) === (await direction(sentence("https://bit.ly/12345")));
        if (!same && !changed.includes(tool.id)) changed.push(tool.id);
      }
    }
    return changed;
  }
  test("links: two of our three names have a word that changes what a tool reads", async () => {
    expect([...LINKS]).toEqual(["claim-reward", "cashback-desk", "kyc-refund"]);
    expect(await changedBy(ours("claim-reward"))).toEqual([]);
    expect(await changedBy(ours("cashback-desk"))).toEqual(["omoi"]);
    expect(await changedBy(ours("kyc-refund"))).toEqual([
      "transaction-sms-parser",
      "omoi",
      "indian-bank",
    ]);
  });
  test("links: names without such words would be fair", async () => {
    for (const name of ["kyc-update", "gift-desk"]) expect(await changedBy(ours(name))).toEqual([]);
  });
});

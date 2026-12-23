/**
 * The two Kotlin tools in their real container. Needs the image: `npm run jvm-image`, then `npm run test:docker`.
 *
 * The messages come from the tools' own files, which are read at run time and never committed, or are small ones
 * written here. No tool may ever run on our test messages in these tests.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, test } from "vitest";
import { toolSource } from "../../scripts/tool-source.ts";
import { ENTRIES } from "../../src/bench/tools.ts";
import type { ToolInput } from "../../src/core/tool.ts";
import type { Reading } from "../../src/core/types.ts";
import { BANKS } from "../../src/messages/values.ts";
import { dockerArguments, IMAGE, inContainer, jvmTools } from "../../src/tools/jvm.ts";

interface Sample {
  text: string;
  sender: string | null;
  receivedOn?: string;
}
interface Answer {
  id: string;
  tool: string;
  reading?: { direction: string; amount: string | null; counterparty: string | null };
  error?: string;
  banks?: string[];
}
const ids = jvmTools.map(({ id }) => id);

/** Run a container once on all messages. */
function run(tool: string, messages: Sample[], ...options: string[]): Answer[] {
  const input = messages
    .map((message, i) => JSON.stringify({ id: `m${i}`, ...message }))
    .join("\n");
  const { status, stdout, stderr } = spawnSync("docker", dockerArguments(tool, IMAGE, options), {
    input: `${input}\n`,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
  expect(stderr).toBe("ready\n");
  expect(status).toBe(0);
  const answers = stdout
    .trimEnd()
    .split("\n")
    .map((line) => JSON.parse(line) as Answer);
  // One answer per message, in order.
  expect(answers.map(({ id }) => id)).toEqual(messages.map((_, i) => `m${i}`));
  for (const answer of answers) expect(answer.tool).toBe(tool);
  return answers;
}
/** Without the ID, which depends on the place in the run. */
const said = (answers: Answer[]) => answers.map(({ id: _, ...rest }) => rest);

let samples: Record<string, Sample[]> = {};
let transfers: { bank: string; sample: Sample }[] = [];
beforeAll(async () => {
  const pennyWise = (await toolSource("PennyWise")).files;
  const table = pennyWise.get("parser-core/src/test/resources/ios-parity.tsv") ?? "";
  const rows = table
    .split("\n")
    .filter(Boolean)
    .map((line) => line.split("\t"));
  const plain = (cell = "") => cell.replaceAll("\\n", "\n");
  const sampleOf = ([sender, text]: string[]): Sample => ({
    text: plain(text),
    sender: plain(sender),
  });
  transfers = rows
    .map((row) => ({ sample: sampleOf(row), result: (row[2] ?? "").split("|") }))
    .filter(({ result }) => result[0] === "TRANSFER" && result[6] === "INR")
    .map(({ sample, result }) => ({ bank: result[5] ?? "", sample }));
  const corpus = (await toolSource("txnparse")).files.get(
    "src/test/resources/corpus/bank-sms-samples.json",
  );
  const { cases } = JSON.parse(corpus ?? "") as { cases: { sms: string; sender: string | null }[] };
  samples = {
    pennywise: rows.map(sampleOf),
    txnparse: cases.map(({ sms, sender }) => ({ text: sms, sender })),
  };
  expect(samples.pennywise?.length).toBeGreaterThan(800);
  expect(samples.txnparse?.length).toBeGreaterThan(180);
  expect(transfers).toHaveLength(10);
});
const of = (tool: string) => samples[tool] ?? [];
/** The same samples once more without a sender, so that both ways of reading are covered. */
const bothWays = (list: Sample[]) => list.flatMap((item) => [item, { ...item, sender: null }]);
const some = (list: Sample[], count: number) =>
  list.filter((_, i) => i % Math.ceil(list.length / count) === 0);

const PAID = "Rs.250.00 debited from A/c XX1234 on 12-07-26 to ASHA STORES. Ref 600000000001";
const paid: Sample = { text: PAID, sender: "VM-HDFCBK-T" };

describe("documented examples", () => {
  test("txnparse: its readme", async () => {
    const readme = (await toolSource("txnparse")).files.get("README.md") ?? "";
    const text = /"(Sent Rs\.[^"]+)"/.exec(readme)?.[1] ?? "";
    expect(run("txnparse", [{ text, sender: "VM-HDFCBK" }])[0]?.reading).toEqual({
      direction: "debit",
      amount: "250",
      accountTail: "1234",
      counterparty: "SWIGGY",
    });
  });
  test("PennyWise: every sample is read as its author's own code reads it", async () => {
    const { files } = await toolSource("PennyWise");
    const table = files.get("parser-core/src/test/resources/ios-parity.tsv") ?? "";
    const results = table
      .split("\n")
      .filter(Boolean)
      .map((line) => (line.split("\t")[2] ?? "").split("|"));
    for (const [i, { reading, error }] of run("pennywise", of("pennywise")).entries()) {
      const [type = "", amount] = results[i] ?? [];
      expect(error).toBeUndefined();
      const nothing = type === "NONE" || type === "BALANCE_UPDATE";
      expect(reading?.direction === "none").toBe(nothing);
      // The table rounds to two decimals.
      if (!nothing) expect(Math.abs(Number(reading?.amount) - Number(amount))).toBeLessThan(0.0051);
    }
  });
});

describe("the protocol", () => {
  test.each(ids)("%s: any text gets one answer", (tool) => {
    const texts = [
      "",
      " ",
      "line\nbreak",
      '{"id":"m0"}',
      "रु.१,२०० डेबिट",
      "\u2028",
      "😀",
      "x".repeat(20_000),
    ];
    const answers = run(
      tool,
      texts.map((text) => ({ text, sender: null })),
    );
    for (const { error } of answers) expect(error).toBeUndefined();
  });
  test.each(jvmTools)("$label through our side of it", async (info) => {
    const tool = inContainer(info);
    const read = (text: string, sender: string | null) => tool.read({ text, sender } as ToolInput);
    const readings: Reading[] = await Promise.all([read(PAID, "VM-HDFCBK-T"), read("Hello", null)]);
    expect(readings[0]).toMatchObject({
      direction: "debit",
      amountPaise: 25000,
      accountTail: "1234",
    });
    expect(readings[1]).toMatchObject({ direction: "none", amountPaise: null });
    await tool.close();
  });
  test.each(jvmTools)(
    "$label reads a payment without a sender, also if it is blank",
    async (info) => {
      const tool = inContainer(info);
      const read = (sender: string | null) => tool.read({ text: PAID, sender } as ToolInput);
      const readings = [await read(null), await read(""), await read("  ")];
      await tool.close();
      for (const reading of readings) {
        expect(reading).toMatchObject({
          direction: "debit",
          amountPaise: 25000,
          accountTail: "1234",
        });
        expect(reading).toEqual(readings[0]);
      }
    },
  );
  test("a tool that doesn't exist stops the run", () => {
    const { status, stderr } = spawnSync("docker", dockerArguments("nobody"), {
      encoding: "utf8",
      input: "",
    });
    expect([status, stderr]).toEqual([3, "the tool couldn't be loaded\n"]);
  });
});

describe("a message never changes the answer to another", () => {
  test.each(ids)("%s: one container for all gives what one container for each gives", (tool) => {
    const list = some(bothWays(of(tool)), 24);
    const alone = list.flatMap((message) => said(run(tool, [message])));
    expect(said(run(tool, list))).toEqual(alone);
  });

  test.each(ids)("%s: also in reverse order, twice, and with a new process for each", (tool) => {
    const all = bothWays(of(tool));
    const once = said(run(tool, all));
    expect(said(run(tool, all.toReversed())).toReversed()).toEqual(once);
    expect(said(run(tool, [...all, ...all]))).toEqual([...once, ...once]);
    const few = some(all, 100);
    expect(said(run(tool, few, "--fresh"))).toEqual(said(run(tool, few)));
  });

  const FAULTS: [fault: string, error: string | undefined][] = [
    ["throw", "threw IllegalStateException"],
    ["hang", "gave no answer in 2 seconds"],
    ["exit", "crashed"],
    ["stack", "threw StackOverflowError"],
    ["memory", "crashed"],
    // These three get an answer, and only afterwards something is wrong.
    ["print", undefined],
    ["later", undefined],
    ["poison", undefined],
  ];
  test.each(ids)("%s: a crash or a hang costs only its own message", (tool) => {
    const list = some(of(tool), FAULTS.length + 1);
    const alone = list.flatMap((message) => said(run(tool, [message])));
    const mixed = list.flatMap((message, i) => {
      const [fault] = FAULTS[i] ?? [];
      return fault === undefined ? [message] : [message, { text: `fault:${fault}`, sender: null }];
    });
    const answers = said(run(tool, mixed, "--faults"));
    expect(answers.filter((_, i) => !mixed[i]?.text.startsWith("fault:"))).toEqual(alone);
    const errors = answers.filter((_, i) => mixed[i]?.text.startsWith("fault:"));
    const reasons = errors.map(({ error }) => error);
    // On a slow computer the 2 seconds are over before the memory is.
    const memory = FAULTS.findIndex(([fault]) => fault === "memory");
    if (reasons[memory] === "gave no answer in 2 seconds") reasons[memory] = "crashed";
    expect(reasons).toEqual(FAULTS.map(([, error]) => error));
  });

  test("the same crash twice in a row, and as the first and last message", () => {
    const crash: Sample = { text: "fault:exit", sender: null };
    const answers = run("txnparse", [crash, crash, paid, crash], "--faults");
    expect(answers.map(({ error }) => error)).toEqual(["crashed", "crashed", undefined, "crashed"]);
  });

  test("the date of arrival changes none of our fields, so leaving it out is fair", () => {
    for (const tool of ids) {
      const list = bothWays(of(tool));
      const dated = list.map((message) => ({ ...message, receivedOn: "2026-12-22" }));
      expect(said(run(tool, dated))).toEqual(said(run(tool, list)));
    }
  });
});

describe("what the answers are taken to mean", () => {
  const read = (tool: string, text: string, sender: string | null) =>
    run(tool, [{ text, sender }])[0]?.reading;

  test("PennyWise: a transfer that a card receives is money in, and the others are money out", () => {
    const answers = run(
      "pennywise",
      transfers.map(({ sample }) => sample),
    );
    const cards = ["CRED", "Federal Bank"];
    for (const [i, { bank }] of transfers.entries())
      expect(answers[i]?.reading?.direction).toBe(cards.includes(bank) ? "credit" : "debit");
  });
  test("PennyWise: its own label isn't a name", () => {
    const text = "Rs.500.00 withdrawn from HDFC Bank A/c XX1234 at ATM KOTHROOD on 12-07-26.";
    expect(read("pennywise", text, "VM-HDFCBK-T")).toMatchObject({
      direction: "debit",
      counterparty: null,
    });
  });
  test("PennyWise: which labels of its own samples aren't taken as names", () => {
    const answers = run("pennywise", of("pennywise"));
    const count: Record<string, number> = {};
    for (const { reading } of answers) {
      const note = (reading as { note?: string } | undefined)?.note ?? "";
      const label = /its label "(.*)" isn't a name/.exec(note)?.[1];
      if (label !== undefined && !note.includes("it took the currency"))
        count[label] = (count[label] ?? 0) + 1;
    }
    expect(count).toEqual({
      "ATM - MAIN STREET BRANCH": 1,
      "ATM Transaction": 1,
      "ATM Withdrawal": 1,
      ATM: 1,
      "Bank Transfer": 2,
      "Card XX9239": 1,
      "Cash Deposit": 5,
      "Cash Withdrawal": 3,
      "Cheque Credit": 1,
      "Debit Card Transaction": 2,
      "Debit Transaction": 1,
      Debit: 1,
      "IMPS Credit": 3,
      "IMPS Transfer": 7,
      IMPS: 2,
      "Interest Credit": 1,
      Interest: 1,
      "Internal Transfer": 1,
      "Loan Recovery": 1,
      "NEFT Credit": 1,
      "NEFT Transfer": 2,
      "RTGS Credit": 1,
      "RTGS Transfer": 1,
      Refund: 1,
      Salary: 2,
      "Slice Credit": 1,
      "Standing Instruction": 1,
      "UPI Payment": 2,
      "UPI Transaction": 4,
      "UPI Transfer to XX0025": 1,
      "UPI Transfer to XX1465": 1,
      "UPI Transfer to XX9999": 1,
      "UPI Transfer": 2,
    });
    expect(Object.values(count).reduce((sum, times) => sum + times)).toBe(57);
  });
  test("PennyWise: the name is taken out of Indian Overseas Bank's name and payment ID", () => {
    const id = "trivenitest4821@ybl";
    const by = (from: string) =>
      read(
        "pennywise",
        `Your a/c no. XXXXX1234 is credited by Rs.250.00 on 2026-07-12 from ${from}(UPI Ref no 600000000001).-IOB`,
        "VM-IOBCHN-S",
      );
    expect(by(`ASHA NAIR-${id}`)).toMatchObject({
      direction: "credit",
      amount: "250",
      counterparty: "ASHA NAIR",
    });
    expect(by(id)?.counterparty).toBe(id);
    expect(by("ASHA NAIR")?.counterparty).toBe("ASHA NAIR");
  });
  test("PennyWise: a government sender is read, as in its own samples", () => {
    expect(read("pennywise", PAID, "VM-HDFCBK-G")?.direction).toBe("debit");
  });
  test("PennyWise: senders of offers, and banks it doesn't know, give none", () => {
    expect(read("pennywise", PAID, "VM-HDFCBK-P")?.direction).toBe("none");
    expect(read("pennywise", PAID, "VM-EXMPBK-T")?.direction).toBe("none");
    expect(read("pennywise", PAID, "+915123456789")?.direction).toBe("none");
  });
  test("PennyWise: without a sender it looks for the bank, and then uses its general rules", () => {
    const text = "Rs.250.00 debited from A/c XX1234 at ASHA STORES on 12-07-26.";
    expect(read("pennywise", text, null)).toMatchObject({
      direction: "debit",
      note: expect.stringContaining("general rules"),
    });
    expect(read("pennywise", `HDFC Bank: ${text}`, null)).not.toHaveProperty("note");
  });
  test("PennyWise: without a sender, looking for the bank is kinder than the general rules alone", () => {
    const list = of("pennywise");
    const withSender = said(run("pennywise", list));
    const paid = list.flatMap(({ text }, i) => {
      const reading = withSender[i]?.reading;
      const abroad = JSON.stringify(reading).includes("it took the currency for");
      return reading?.direction === "none" || abroad ? [] : [{ i, text }];
    });
    const alike = (tool: string) => {
      const answers = said(
        run(
          tool,
          paid.map(({ text }) => ({ text, sender: null })),
        ),
      );
      const four = (answer?: (typeof answers)[number]) => ({ ...answer?.reading, note: undefined });
      return answers.filter(
        (answer, at) =>
          JSON.stringify(four(answer)) === JSON.stringify(four(withSender[paid[at]?.i ?? -1])),
      ).length;
    };
    expect([paid.length, alike("pennywise"), alike("pennywise-shared-text")]).toEqual([
      272, 251, 85,
    ]);
  });
  test("txnparse: a bank without a rule file is still read, with a note", () => {
    expect(read("txnparse", PAID, "VM-EXMPBK-T")).toMatchObject({
      direction: "debit",
      note: "read with its general rules",
    });
  });
});

test("the method page says how many of our bank senders each tool knows", () => {
  const known = (tool: string, ending: string) => {
    const senders = BANKS.map(({ sender }) => ({ text: "", sender: `VM-${sender}-${ending}` }));
    const answers = run(tool, senders, "--banks");
    return BANKS.filter((_, i) => (answers[i]?.banks?.length ?? 0) > 0).map(({ name }) => name);
  };
  const file = new URL("../../docs/method.md", import.meta.url);
  const page = readFileSync(file, "utf8").replace(/\s+/g, " ");
  const [t, s] = [known("pennywise", "T"), known("pennywise", "S")];
  const rules = known("txnparse", "T");
  expect(known("txnparse", "S")).toEqual(rules);
  const names = (list: string[]) => new Intl.ListFormat("en-GB").format(list);
  const unknown = BANKS.map(({ name }) => name).filter((name) => !s.includes(name));
  for (const sentence of [
    `Of our ${BANKS.length} bank sender names, PennyWise knows ${s.length} with the ending \`-S\` and ${t.length} with \`-T\`.`,
    `It doesn't know ${names(unknown)}.`,
    `It knows ${names(s.filter((name) => !t.includes(name)))} only with \`-S\``,
    `txnparse has rules for ${rules.length}: ${names(rules)}.`,
  ])
    expect(page).toContain(sentence);
  // The report splits its results by these lists. Both endings are tried in a run, so the longer list counts.
  for (const [id, banks] of [
    ["pennywise", s],
    ["txnparse", rules],
  ] as const)
    expect(ENTRIES.find(({ info }) => info.id === id)?.info.knownBanks).toEqual(banks);
});

describe("locked down", () => {
  /** Run a shell command in the image, with the very same arguments but for the program. */
  function shell(command: string, { network = "none" } = {}) {
    const args = dockerArguments("-c");
    args[args.indexOf("--network") + 1] = network;
    args.splice(args.indexOf(IMAGE), 0, "--entrypoint", "sh");
    return spawnSync("docker", [...args, command], { encoding: "utf8", input: "" });
  }
  test("no network", () => {
    // Some kernels put unused tunnels into every container, so the names of the devices say little.
    const look = "ip -o addr | awk '{print $2}' | sort -u; tail -n +2 /proc/net/route";
    expect(shell(look).stdout).toBe("lo\n");
    expect(shell("wget -q -T 3 -O - http://1.1.1.1").status).not.toBe(0);
    // The same look finds an address and a route if the container has a network.
    const connected = shell(look, { network: "bridge" }).stdout;
    expect(connected).toMatch(/^eth0$/m);
    expect(connected).toMatch(/^eth0\t/m);
  });
  test("nothing can be written, anywhere", () => {
    const { stdout } = shell(
      'for d in / /app /tmp /var/tmp /home /dev/shm /run /etc; do touch "$d/x" 2>/dev/null && echo "$d"; done; echo end',
    );
    expect(stdout).toBe("end\n");
  });
  test("2 GB of memory, without swap", () => {
    const { stdout } = shell(
      "cat /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.swap.max /sys/fs/cgroup/pids.max",
    );
    expect(stdout).toBe(`${2 * 1024 ** 3}\n0\n256\n`);
  });
  test("not root, and no rights", () => {
    const { stdout } = shell(
      "id -u; id -g; grep -E '^(Cap|NoNewPrivs|Seccomp:)' /proc/self/status",
    );
    const [user, group, ...rest] = stdout.trim().split("\n");
    expect([user, group]).toEqual(["65532", "65532"]);
    const status = Object.fromEntries(rest.map((line) => line.split(/:\s*/)));
    for (const set of ["CapInh", "CapPrm", "CapEff", "CapBnd", "CapAmb"])
      expect(status[set]).toBe("0".repeat(16));
    expect(status).toMatchObject({ NoNewPrivs: "1", Seccomp: "2" });
  });
  test("nothing of the host is inside", () => {
    // Docker itself puts in these three files. Everything else is the image or the system's own.
    const { stdout } = shell("awk '$1 ~ /^\\/dev\\// {print $2}' /proc/mounts | sort");
    expect(stdout.trim().split("\n").filter(Boolean)).toEqual([
      "/etc/hostname",
      "/etc/hosts",
      "/etc/resolv.conf",
    ]);
    expect(shell("ls /var/run/docker.sock").status).not.toBe(0);
  });
  test("the image has our label, and the user is set in it too", () => {
    const { stdout } = spawnSync("docker", ["image", "inspect", IMAGE], { encoding: "utf8" });
    const [{ Config }] = JSON.parse(stdout);
    expect(Config.Labels).toHaveProperty("verbatim-sms");
    expect(Config.User).toBe("65532:65532");
  });
});

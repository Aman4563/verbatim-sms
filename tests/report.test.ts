/** The figures of the report, compared with ones that were worked out by hand, and what the page says about them. */
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { checkPublicText } from "../scripts/public-text.ts";
import { reportPage } from "../src/bench/page.ts";
import {
  assertBelongs,
  countAll,
  MAIN_PART,
  type Results,
  runFacts,
  type Summary,
  summarise,
  tally,
  UNLIKE_PUBLIC,
} from "../src/bench/report.ts";
import type { ToolInfo } from "../src/bench/tools.ts";
import { clusterInterval, intervalRows, pairedInterval } from "../src/core/bootstrap.ts";
import type { FieldResult } from "../src/core/score.ts";
import { FIELDS, type Field, type Message, type Reading } from "../src/core/types.ts";
import { indexed, info, NOTHING, other, PAID, payment } from "./fixtures/bench.ts";
import { type Answer, MARK, outcomesOf, resultsOf, status, statuses } from "./fixtures/results.ts";

const late: Reading = { ...NOTHING, failed: "gave no answer in 2 seconds" };
const isPayment = ({ gold }: Message) => gold.direction !== "none";
const perfect: Answer = (message) => (isPayment(message) ? PAID : NOTHING);
const names = (from: string, to: number) => Array.from({ length: to }, (_, i) => `${from}${i + 1}`);
/** 12 payments and 4 other messages, each with a wording of its own. */
const paid = names("p", 12).map((id) => payment(id));
const others = names("o", 4).map((id) => other(id));
const messages = [...paid, ...others];
/** Right for these messages, and silent for the rest. */
const knows =
  (...ids: string[]): Answer =>
  (message, sender) =>
    ids.includes(message.id) ? perfect(message, sender) : NOTHING;

const main = (summary: Summary, tool: string, set = "dev", group = "all") => {
  const part = summary.sets[set]?.groups[group]?.tools[tool]?.parts[MAIN_PART];
  if (part === undefined) throw new Error("no such result");
  return part;
};
const only = (list: Message[], answer: Answer, tool = info("a"), withSender = true) => {
  const outcomes = outcomesOf(list, tool, answer);
  const items = countAll(list.map(indexed), outcomes, { label: "guide", withSender });
  return tally("dev", items, true);
};

describe("one tool on five messages, worked out by hand", () => {
  // p1 all right. p2 a longer name. p3 the balance as the amount. p4 not seen as a payment. o1 seen as one.
  const answers: Record<string, Reading> = {
    p1: PAID,
    p2: { ...PAID, counterparty: "Zebra Lanterns Shop" },
    p3: { ...PAID, amountPaise: 9900 },
    p4: NOTHING,
    o1: PAID,
  };
  const five = ["p1", "p2", "p3", "p4"].map((id) => payment(id)).concat(other("o1"));
  const own = only(five, ({ id }) => answers[id] as Reading);

  test("whole messages", () => {
    expect(own).toMatchObject({
      messages: 5,
      payments: 4,
      missing: [],
      waiting: 0,
      right: 1,
      paymentsRight: 1,
      // p1, p2 and p3, and o1 as well.
      readAsPayment: 4,
      withoutCounterparty: 2,
      lenientCounterparty: 2,
      rightOnOffered: 1,
      falsePayments: 1,
      notOffered: {},
      failures: {},
    });
  });
  test("each field: the direction of all five, and the rest of the four payments", () => {
    const none = { missing: 0, invented: 0, "not-offered": 0 };
    expect(own.fields).toEqual({
      direction: { ...none, right: 3, wrong: 0, missing: 1, invented: 1 },
      amountPaise: { ...none, right: 2, wrong: 1, missing: 1 },
      accountTail: { ...none, right: 3, wrong: 0, missing: 1 },
      counterparty: { ...none, right: 2, wrong: 1, missing: 1 },
    });
  });
  test("four payments are too few for an interval", () => {
    expect(own.byRoot).toBeNull();
    expect(own.byBank).toBeNull();
  });
});

describe("intervals", () => {
  test("count wordings, not messages, and only from 10 payment wordings on", () => {
    // The same 12 payments in 12, 10 and 9 wordings.
    const inRoots = (n: number) =>
      paid.map((message, i) => ({ ...message, root: `r-${Math.min(i, n - 1)}` }));
    const ends = (n: number) => only(inRoots(n), perfect).byRoot;
    expect(ends(9)).toBeNull();
    // The label guide's table: 10 wordings, all right.
    const [low, ten] = [ends(12)?.low ?? 0, ends(10)?.low ?? 0];
    expect(ten).toBeLessThanOrEqual(0.692);
    expect(low).toBeGreaterThan(ten);
  });
  test("are those of the core, by wording and by bank", () => {
    const list = messages.map((message, i) => ({ ...message, bank: `Bank ${i % 4}` }));
    const right = (id: string) => Number(id !== "p1" && id !== "p2");
    const own = only(list, (message, sender) =>
      right(message.id) ? perfect(message, sender) : NOTHING,
    );
    const rows = list.map((message) => ({ message, value: right(message.id) }));
    for (const [ends, by] of [
      [own.byRoot, "root"],
      [own.byBank, "bank"],
    ] as const) {
      const { low, high } = clusterInterval(intervalRows(rows, by));
      expect(ends?.low).toBeCloseTo(low, 5);
      expect(ends?.high).toBeCloseTo(high, 5);
    }
  });
});

describe("a field that a tool doesn't offer", () => {
  const offered = FIELDS.filter((field) => field !== "accountTail");
  const noAccount = info("b", { offered });
  const answer: Answer = (message, sender) => ({
    ...perfect(message, sender),
    accountTail: null,
    offered,
  });
  test("isn't wrong, but the message isn't right in all four either", () => {
    const own = only(messages, answer, noAccount);
    expect(own).toMatchObject({
      right: 4,
      rightOnOffered: 16,
      notOffered: { accountTail: 12 },
    });
    expect(own.fields.accountTail).toEqual({
      right: 0,
      wrong: 0,
      missing: 0,
      invented: 0,
      "not-offered": 12,
    });
  });
  test("can depend on the message", () => {
    const some: Answer = (message, sender) =>
      message.id === "p1" ? answer(message, sender) : perfect(message, sender);
    expect(only(messages, some)).toMatchObject({ right: 15, notOffered: { accountTail: 1 } });
  });
  test("a wrong value beside it still counts", () => {
    const wrong: Answer = (message, sender) => ({ ...answer(message, sender), amountPaise: 5 });
    expect(only(messages, wrong, noAccount)).toMatchObject({ rightOnOffered: 4 });
  });
  test("keeps the tool from being the one that others are compared with", () => {
    const results = resultsOf({ dev: messages }, [
      [noAccount, answer],
      // Right on one message, where the tool without an account is right on four.
      [info("a"), ({ id }) => (id === "p1" || id.startsWith("o") ? PAID : NOTHING)],
    ]);
    expect(main(summarise(results), "a").withSender.right).toBe(1);
    expect(main(summarise(results), "b").withSender.right).toBe(4);
    const { differences } = summarise(results).sets.dev?.groups.all ?? {};
    expect(differences?.leader).toBe("a");
    const page = reportPage(summarise(results), results.statuses);
    expect(page).toMatch(/\| Tool b +\| .*\| account in 12 of 12 +\|/);
    expect(page).toMatch(/\| Tool b +\| account +\| not offered +\|/);
    // Never a bare share for all four fields, and a comparison says so too.
    expect(page).toMatch(/\| Tool b +\| 25\.0% \(4 of 16\) † +\|/);
    expect(page).toMatch(/\| Tool b +\| 0\.0% \(0 of 12\) † +\| 100\.0% \(4 of 4\) +\|/);
    expect(page).not.toMatch(/\| Tool a +\|[^\n]*†/);
    const more = resultsOf({ dev: messages }, [
      [noAccount, answer],
      [info("a"), perfect],
    ]);
    expect(reportPage(summarise(more), more.statuses)).toMatch(
      /\| Tool b +\|[^\n]*lower, but it doesn't offer all four fields/,
    );
  });
});

describe("a missing outcome", () => {
  const without = (results: Results, id: string, of = "a") => {
    const set = results.sets.dev;
    if (set) set.outcomes[of] = (set.outcomes[of] ?? []).filter((outcome) => outcome.id !== id);
    return results;
  };
  const two = (): [ToolInfo, Answer][] => [
    [info("a"), perfect],
    [info("b"), knows("p1")],
  ];
  test("is listed, and the number of messages stays the same", () => {
    const results = without(resultsOf({ dev: messages }, two()), "p3");
    const summary = summarise(results);
    expect(summary.missing.filter(({ set }) => set === "dev")).toEqual([
      { set: "dev", tool: "a", ids: ["p3"] },
    ]);
    expect(main(summary, "a").withSender).toMatchObject({
      messages: 16,
      right: 15,
      missing: ["p3"],
      byRoot: null,
      byBank: null,
    });
    const page = reportPage(summary, results.statuses);
    expect(page).toContain("15 of 16, 1 missing");
    expect(page).toContain("- Tool a on `dev`: `p3`");
    // No share of 15 or 16 messages for that tool.
    expect(page).not.toMatch(/\| Tool a +\|[^\n]*\d%/);
  });
  test("a tool with no outcomes at all stays visible as missing in every table", () => {
    const results = resultsOf({ dev: messages }, two());
    const set = results.sets.dev;
    if (set) set.outcomes.a = [];
    const summary = summarise(results);
    expect(summary.missing).toContainEqual({ set: "dev", tool: "a", ids: "all" });
    const page = reportPage(summary, results.statuses);
    // The tool is still a row in the tables, shown as missing or a dash, and never with a share.
    const rows = page.split("\n").filter((line) => line.startsWith("| Tool a "));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows.some((row) => row.includes("missing"))).toBe(true);
    for (const row of rows) expect(row).not.toMatch(/\d%/);
  });
  test("the kind table shows a dash only for a kind that has a missing outcome", () => {
    const list = [
      payment("p1"),
      other("o1", { kind: "otp" }),
      other("o2", { kind: "fake-credit" }),
    ];
    const results = without(resultsOf({ dev: list }, [[info("a"), perfect]]), "o1");
    const page = reportPage(summarise(results), results.statuses);
    const row = (kind: string) =>
      page.split("\n").find((line) => line.startsWith(`| ${kind} `)) ?? "";
    // The otp kind lost its outcome, so a dash; fake-credit keeps its count.
    expect(row("otp")).toContain("–");
    expect(row("fake-credit")).toMatch(/\| 0 \/ 0 +\|/);
  });
  test("keeps the tool from being the highest, and from a comparison", () => {
    const { differences } =
      summarise(without(resultsOf({ dev: messages }, two()), "p3")).sets.dev?.groups.all ?? {};
    expect(differences).toMatchObject({ leader: "b", tools: { a: { missing: 1 } } });
  });
  test("is also one if only the repeat with another sender is lacking", () => {
    const list = messages.map((message) => ({ ...message, sender: "VM-AXISBK-T" }));
    const results = resultsOf({ dev: list }, two());
    const set = results.sets.dev;
    if (set) {
      set.outcomes.a = (set.outcomes.a ?? []).filter(
        ({ id, rule }) => !(id === "p3" && rule === "ending"),
      );
    }
    const summary = summarise(results);
    expect(main(summary, "a").withSender.missing).toEqual(["p3"]);
    expect(main(summary, "a").withoutSender.missing).toEqual([]);
    expect(summary.missing).toContainEqual({ set: "dev", tool: "a", ids: ["p3"] });
  });
  test("a tool that never ran and a set that nobody read are listed too", () => {
    const results = resultsOf({ dev: messages }, two());
    delete results.sets.dev?.outcomes.b;
    const summary = summarise(results);
    expect(summary.missing).toContainEqual({ set: "dev", tool: "b", ids: "all" });
    expect(summary.missing).toContainEqual({ set: "scam-text", tool: "a", ids: "all" });
    const page = reportPage(summary, results.statuses);
    expect(page).toContain("- Tool b on `dev`: all messages");
    expect(page).toContain("no outcomes for 16");
  });
  test("nothing is listed if nothing is missing", () => {
    const sets = Object.fromEntries(
      [
        "dev",
        "paisaparse-test",
        "paisaparse-hard",
        "paisaparse-warning",
        "payment-corpus",
        "scam-text",
      ].map((name) => [name, messages]),
    );
    const results = resultsOf(sets, two());
    expect(summarise(results).missing).toEqual([]);
    expect(reportPage(summarise(results), results.statuses)).toContain("None: every tool has");
  });
});

describe("the difference to the highest tool", () => {
  const difference = (a: Answer, b: Answer) => {
    const results = resultsOf({ dev: messages }, [
      [info("a"), a],
      [info("b"), b],
    ]);
    const summary = summarise(results);
    const one = summary.sets.dev?.groups.all?.differences;
    return { one, page: reportPage(summary, results.statuses) };
  };
  test("is no clear one if the interval includes 0", () => {
    const { one, page } = difference(perfect, (message, sender) =>
      message.id === "p1" ? NOTHING : perfect(message, sender),
    );
    // One message of 16.
    expect(one).toMatchObject({ leader: "a", tools: { b: { difference: -0.0625, clear: false } } });
    expect(page).toMatch(/\| Tool b +\| -6\.3 points +\| .* \| no clear difference +\|/);
  });
  test("is no clear one either if the interval ends just above 0", () => {
    const list = names("p", 100).map((id) => payment(id));
    const results = resultsOf({ dev: list }, [
      [info("a"), perfect],
      [info("b"), (message, s) => (message.id === "p1" ? NOTHING : perfect(message, s))],
    ]);
    const own = summarise(results).sets.dev?.groups.all?.differences?.tools.b;
    if (own === undefined || "missing" in own) throw new Error("no interval");
    expect(own.interval.high).toBeGreaterThan(0);
    expect(own.interval.high).toBeLessThan(0.05);
    expect(own.clear).toBe(false);
  });
  test("is one if it doesn't", () => {
    const { one, page } = difference(perfect, () => NOTHING);
    expect(one).toMatchObject({ leader: "a", tools: { b: { difference: -0.75, clear: true } } });
    expect(page).toMatch(/\| Tool b +\| -75\.0 points +\| .* \| lower +\|/);
  });
  test("is the paired interval of the core", () => {
    const rows = (right: (id: string) => boolean) =>
      intervalRows(
        messages.map((message) => ({ message, value: right(message.id) ? 1 : 0 })),
        "root",
      );
    const ends = pairedInterval(
      rows((id) => id !== "p1"),
      rows(() => true),
    );
    const { one } = difference(perfect, (message, sender) =>
      message.id === "p1" ? NOTHING : perfect(message, sender),
    );
    const own = one?.tools.b;
    if (own === undefined || "missing" in own) throw new Error("no interval");
    expect(own.interval.low).toBeCloseTo(ends.low, 5);
    expect(own.interval.high).toBeCloseTo(ends.high, 5);
  });
});

describe("senders in a second form, crashes, late answers and notes", () => {
  const list = [
    payment("a", { sender: "VM-AXISBK-T" }),
    payment("b", { sender: "VM-AXISBK-T" }),
    payment("c", { sender: "VM-AXISBK-T" }),
    payment("d", { sender: "BANDHN" }),
    payment("e"),
  ];
  test("a failure hidden by a better second reading still counts", () => {
    const tool = info("a");
    // "a" crashes with its -T sender as sent, but reads right with the -S second form.
    const answer: Answer = (message, sender) =>
      message.id === "a" && sender?.endsWith("-T")
        ? { ...NOTHING, failed: "crashed" }
        : perfect(message, sender);
    const outcomes = outcomesOf(list, tool, answer);
    const items = countAll(list.map(indexed), outcomes, { label: "guide", withSender: true });
    const result = tally("dev", items, false);
    // The second form made "a" right, yet its crash as sent is still counted.
    expect(result.right).toBe(5);
    expect(result.rescued).toBe(1);
    expect(result.failures.crashed).toBe(1);
  });
  test("each rule is counted: tried, changed, made right", () => {
    // Takes only -S. It then reads "a" and "d" right, and "b" with another name. It always reads "c" as sent.
    const answer: Answer = (message, sender) => {
      if (message.id === "c") return PAID;
      if (sender !== null && !sender.endsWith("-S")) return NOTHING;
      return message.id === "b" ? { ...PAID, counterparty: "Ola" } : PAID;
    };
    const facts = runFacts(list.map(indexed), info("a"), outcomesOf(list, info("a"), answer));
    expect(facts.rules).toEqual({
      ending: { repeated: 3, changed: 2, madeRight: 1 },
      "bank-name": { repeated: 1, changed: 1, madeRight: 1 },
    });
    expect(only(list, answer).right).toBe(4);
  });
  test("late, read again, late again, and still waiting", () => {
    const tool = info("a");
    const first = outcomesOf(list, tool, ({ id }) => (id === "e" ? PAID : late));
    const second = (id: string, answer: Answer) =>
      outcomesOf(
        list.filter((message) => message.id === id),
        tool,
        answer,
        { again: true },
      );
    const outcomes = [...first, ...second("a", perfect), ...second("b", () => late)];
    expect(runFacts(list.map(indexed), tool, outcomes).late).toEqual({
      messages: 4,
      again: 2,
      stillLate: 1,
      waiting: 2,
    });
    const items = countAll(list.map(indexed), outcomes, { label: "guide", withSender: true });
    expect(tally("dev", items, true)).toMatchObject({
      right: 2,
      waiting: 2,
      // Every late reading counts, both sender forms and the one-more-try, not only the one that counts.
      failures: { late: 10 },
    });
    const slow: Answer = (message, s) => (message.id === "p1" ? late : perfect(message, s));
    const results = resultsOf({ dev: messages }, [[tool, slow]]);
    expect(reportPage(summarise(results), results.statuses)).toContain(
      "93.8% (15 of 16), 1 to be read again",
    );
  });
  test("a failure is wrong, also where nothing was paid", () => {
    const crashes: Answer = () => ({ ...NOTHING, failed: "crashed" });
    expect(only(messages, crashes)).toMatchObject({
      right: 0,
      falsePayments: 0,
      failures: { crashed: 16 },
    });
  });
  test("notes and doubts", () => {
    const tool = info("a", { marks: { "a note": "general-rules" } });
    const answer: Answer = ({ id }) => {
      if (id === "a") return { ...PAID, note: "a note" };
      // 99 rupees aren't in the text, and neither is this name.
      if (id === "b") return { ...PAID, amountPaise: 9900, note: "a note" };
      if (id === "c") return { ...PAID, counterparty: "Lanterns" };
      return id === "d" ? NOTHING : PAID;
    };
    const facts = runFacts(list.map(indexed), tool, outcomesOf(list, tool, answer));
    expect(facts.marks).toEqual({
      "general-rules": {
        withSender: { answers: 2, right: 1 },
        withoutSender: { answers: 2, right: 1 },
      },
    });
    // "d" gave no answer to look at. Of the two wrong ones, the name that is in the text isn't noticed.
    expect(facts.checks.withSender).toMatchObject({ wrong: 2, caught: 1, right: 2, doubted: 0 });
    expect(facts.checks.withSender.byCheck["in-text"]).toEqual({ caught: 1, doubted: 0 });
  });
});

describe("parts of the public set", () => {
  test("languages, banks and kinds", () => {
    const list = [
      ...paid,
      payment("h1", { lang: "hinglish", bank: "Yes Bank" }),
      payment("i1", { lang: "hi", bank: "Yes Bank" }),
      other("x1", { bank: "Unnamed bank", kind: "fake-credit" }),
      ...others,
    ];
    const tool = info("a", { knownBanks: ["Axis Bank"] });
    const results = resultsOf({ dev: list }, [[tool, () => PAID]]);
    const parts = summarise(results).sets.dev?.groups.all?.tools.a?.parts ?? {};
    const sizes = Object.entries(parts).map(([name, { withSender }]) => [
      name,
      withSender.right,
      withSender.messages,
    ]);
    expect(sizes).toEqual([
      ["en-hinglish", 13, 18],
      ["all", 14, 19],
      ["en", 12, 17],
      ["hinglish", 1, 1],
      ["hi", 1, 1],
      ["known-banks", 12, 16],
      ["other-banks", 2, 2],
    ]);
    const kinds = summarise(results).sets.dev?.groups.all?.tools.a?.falseByKind;
    expect(kinds).toEqual({
      "fake-credit": {
        messages: 1,
        withSender: { count: 1, missing: 0 },
        withoutSender: { count: 1, missing: 0 },
      },
      otp: {
        messages: 4,
        withSender: { count: 4, missing: 0 },
        withoutSender: { count: 4, missing: 0 },
      },
    });
  });
});

describe("payments and other messages apart", () => {
  const results = resultsOf({ dev: messages }, [
    [info("a"), knows("p1", "p2", "p3")],
    [info("silent"), () => NOTHING],
    [info("eager"), () => PAID],
  ]);
  /** The part of the page from the title of that table to the next one. */
  const tableOf = (from: Results) => {
    const page = reportPage(summarise(from), from.statuses);
    const start = page.indexOf("payments and other messages apart");
    return page.slice(start, page.indexOf("\n\n**", start));
  };
  test("show that a tool without any answer is right about everything that isn't a payment", () => {
    const table = tableOf(results);
    // Then how often it says that something was paid, and how often that is right in all four fields.
    const row = (name: string) =>
      table
        .split("\n")
        .find((line) => line.startsWith(`| ${name} `))
        ?.split("|")
        .slice(2, -1)
        .map((cell) => cell.trim());
    expect(row("Tool a")).toEqual([
      "25.0% (3 of 12)",
      "100.0% (4 of 4)",
      "3 of 16",
      "100.0% (3 of 3)",
    ]);
    expect(row("Tool silent")).toEqual(["0.0% (0 of 12)", "100.0% (4 of 4)", "0 of 16", "–"]);
    expect(row("Tool eager")).toEqual([
      "100.0% (12 of 12)",
      "0.0% (0 of 4)",
      "16 of 16",
      "75.0% (12 of 16)",
    ]);
    expect(table).toContain(
      'Whoever says "no payment" to every message gets 25.0% (4 of 16) of all messages right.',
    );
  });
  test("aren't told apart for a tool with outcomes missing", () => {
    const some = resultsOf({ dev: messages }, [[info("a"), perfect]]);
    const own = some.sets.dev?.outcomes;
    if (own?.a === undefined) throw new Error("no outcomes");
    own.a = own.a.filter(({ id }) => id !== "p1");
    expect(tableOf(some)).toMatch(/\| Tool a +\| – +\| – +\| – +\| – +\|/);
  });
});

describe("messages by other people", () => {
  const few = messages.map((message, i) => ({ ...message, root: `r-${i % 8}${message.kind}` }));
  const results = resultsOf({ "paisaparse-hard": messages, "payment-corpus": few }, [
    [info("a"), perfect],
  ]);
  const summary = summarise(results);
  const part = (set: string, name: string) =>
    summary.sets[set]?.groups.all?.tools.a?.parts[name]?.withSender;
  test("fewer than 10 payment wordings: counts, and no interval for any part", () => {
    expect(summary.sets["payment-corpus"]?.groups.all?.paymentRoots).toBe(8);
    for (const name of ["all", "payments", "others"]) {
      expect(part("payment-corpus", name)).toMatchObject({ byRoot: null, byBank: null });
    }
    expect(part("paisaparse-hard", "payments")?.byRoot).not.toBeNull();
    const page = reportPage(summary, results.statuses);
    const table = page.slice(page.indexOf("**`payment-corpus`**"), page.indexOf("## Missing"));
    expect(table).toMatch(/\| Tool a \| 12 of 12 +\| 0 of 4/);
    expect(table).not.toContain("%");
    expect(table).toContain("Fewer than 10 independent payments");
  });
  test.each([
    [9, false],
    [10, true],
  ])("a set with %i payment wordings has an interval: %s", (n, has) => {
    const list = paid.map((message, i) => ({ ...message, root: `r-${Math.min(i, n - 1)}` }));
    const own = summarise(resultsOf({ "paisaparse-hard": list }, [[info("a"), perfect]]));
    const payments = own.sets["paisaparse-hard"]?.groups.all?.tools.a?.parts.payments;
    expect(payments?.withSender.byRoot !== null).toBe(has);
  });
  test("results by the published labels stand beside ours", () => {
    const both = resultsOf({ "payment-corpus": messages }, [[info("a"), perfect]]);
    const about = both.manifest.sets["payment-corpus"];
    const set = both.sets["payment-corpus"];
    if (!about || !set) throw new Error("no set");
    about.labels = ["guide", "published"];
    // Lacking at first.
    expect(summarise(both).missing).toContainEqual({
      set: "payment-corpus",
      tool: "a",
      ids: "all",
    });
    set.outcomes.a = (set.outcomes.a ?? []).flatMap((outcome) => [
      outcome,
      { ...outcome, label: "published" as const, right: outcome.id === "p1" },
    ]);
    const own = summarise(both).sets["payment-corpus"]?.groups.all?.tools.a;
    expect(own?.parts.all?.withSender.right).toBe(16);
    expect(own?.published?.withSender.right).toBe(1);
  });
});

describe("the closed test", () => {
  // 15 payments and 5 others. 3 payments and 1 other resemble a public wording.
  const closed = [
    ...names("p", 15).map((id) => payment(id)),
    ...names("o", 5).map((id) => other(id)),
  ];
  const alike = new Set(["p1", "p2", "p3", "o1"]);
  const results = resultsOf({ sealed: closed }, [
    [info("a"), (message, sender) => (alike.has(message.id) ? perfect(message, sender) : NOTHING)],
    [info("b"), perfect],
  ]);
  const set = results.sets.sealed;
  if (set) {
    set.index = set.index.map((item) =>
      alike.has(item.id) ? { ...item, likePublic: true as const } : item,
    );
  }
  const summary = summarise(results);
  const page = reportPage(summary, results.statuses);

  test("has results for all wordings and for those without a public counterpart", () => {
    const groups = summary.sets.sealed?.groups;
    expect(Object.keys(groups ?? {})).toEqual(["all", UNLIKE_PUBLIC]);
    expect(groups?.all).toMatchObject({ messages: 20, wordings: 20 });
    expect(groups?.[UNLIKE_PUBLIC]).toMatchObject({ messages: 16, wordings: 16, paymentRoots: 12 });
    // 4 payments' worth of answers and the others that are right with nothing.
    expect(main(summary, "a", "sealed").withSender.right).toBe(3 + 5);
    expect(main(summary, "a", "sealed", UNLIKE_PUBLIC).withSender.right).toBe(4);
    expect(page).toContain("### All 20 wordings");
    expect(page).toContain("### The 16 wordings without a public counterpart");
  });
  test("isn't mentioned as missing if it hasn't been opened", () => {
    const without = summarise(resultsOf({ dev: messages }, [[info("a"), perfect]]));
    expect(without.missing.map(({ set: name }) => name)).not.toContain("sealed");
  });
});

describe("the page", () => {
  const all = resultsOf(
    { dev: messages, "paisaparse-hard": messages, "scam-text": others, sealed: messages },
    [
      [info("a", { knownBanks: ["Axis Bank"], marks: { x: "general-rules" } }), perfect],
      [info("small-model", { label: "A small model", claimsHindi: true }), knows("p1", "p2")],
    ],
  );
  const text = reportPage(summarise(all), all.statuses);
  /** Each table with the two paragraphs around it. */
  const tables = text
    .split("\n\n")
    .flatMap((part, i, parts) =>
      part.startsWith("| ") ? [{ title: parts[i - 1], after: parts[i + 1] }] : [],
    );

  test("every table says that AI, not a person, checked the labels", () => {
    expect(tables.length).toBeGreaterThan(15);
    for (const { title, after } of tables) {
      expect(title).toMatch(/^\*\*.+\*\*$/);
      expect(after).toMatch(/^_Labels: .*\bAI\b.*(?:not by a person|not a person|no person did)/);
    }
  });
  test("the words change once a person has checked the public messages, and not before", () => {
    const line = (over: Parameters<typeof statuses>[0]) =>
      reportPage(summarise(all), statuses(over))
        .split("\n")
        .find((one) => one.startsWith("_Labels:"));
    expect(line({ state: "partly", checked: 40 })).toContain("40 of 360, which isn't enough");
    const done = line({ state: "checked", checked: 360, seededCaught: 9, seededTotal: 10 });
    expect(done).toContain("A person has looked at all 360");
    expect(done).toContain("9 of 10 were noticed");
  });
  test("says before any figure that no person has checked the labels, for as long as that is so", () => {
    const top = (over: Parameters<typeof statuses>[0] = {}) => {
      const page = reportPage(summarise(all), statuses(over));
      return page.slice(0, page.indexOf("## "));
    };
    expect(top()).toContain("**No person has checked the labels of our own messages yet.**");
    expect(top({ state: "partly", checked: 40 })).toContain(
      "**A person has checked only 40 of the 360 labels of our own messages yet.**",
    );
    expect(top({ state: "checked", checked: 360 })).not.toMatch(/checked/);
  });
  test("names the tools whose adapter was corrected after the first results", () => {
    const some = resultsOf({ dev: messages }, [
      [info("indicfin"), perfect],
      [info("omoi"), perfect],
    ]);
    const page = reportPage(summarise(some), some.statuses);
    const line = (start: string) => page.split("\n").find((one) => one.startsWith(start));
    const corrected = "Its adapter was corrected after the first results were known";
    expect(line("- **Tool indicfin**")).toContain(corrected);
    expect(line("- **Tool omoi**")).not.toContain("corrected");
    expect(page).toContain("docs/method.md#what-we-changed-after-the-first-results");
    expect(page).toContain("The adapters of all other tools are those of the first run.");
    // Without such a tool there is nothing to explain.
    expect(text).not.toContain("corrected");
  });
  test("links to the page of a tool's author", () => {
    const some = resultsOf({ dev: messages }, [
      [info("x", { label: "altslate small, shrunk by us" }), perfect],
      [info("y", { label: "smsledger (repository version)" }), perfect],
    ]);
    const page = reportPage(summarise(some), some.statuses);
    expect(page).toContain(
      "- **[altslate small, shrunk by us](https://huggingface.co/altslate/indian-sms-transaction-parser-small)**, version 1.0",
    );
    expect(page).toContain(
      "- **[smsledger (repository version)](https://github.com/safwanpp/smsledger)**, version 1.0",
    );
  });
  test("says in words that a tool has no licence", () => {
    const some = resultsOf({ dev: messages }, [
      [info("x", { licence: "none stated" }), perfect],
      [info("y", { licence: "MIT" }), perfect],
    ]);
    const page = reportPage(summarise(some), some.statuses);
    expect(page).toContain("- **Tool x**, version 1.0, no licence stated. Reports:");
    expect(page).toContain("- **Tool y**, version 1.0, MIT. Reports:");
  });
  test("explains why a tool that says nothing gets some of the fields right", () => {
    const start = text.indexOf("each field, with the sender");
    expect(text.slice(start, text.indexOf("\n\n**", start))).toContain(
      "If a payment names no account or no counterparty, it is right to leave that out.",
    );
  });
  test("says that a set has no payment, and not that it has 0 in 0", () => {
    const part = text.slice(text.indexOf("**`scam-text`**"), text.indexOf("## Missing"));
    expect(part).toContain("4 messages in 4 independent wordings, and none is a payment.");
    expect(text).not.toContain("0 payments");
  });
  test("has no share of nothing, also in a language without messages", () => {
    expect(text).toContain("Public messages, Hindi");
    expect(text).not.toContain("NaN");
  });
  test("tells names with a comma in them apart", () => {
    const some = resultsOf({ dev: messages }, [
      [info("x", { label: "Small", claimsHindi: true }), perfect],
      [info("y", { label: "Small, cut down", claimsHindi: true }), perfect],
    ]);
    expect(reportPage(summarise(some), some.statuses)).toContain(
      "These say that they read Hindi: Small; Small, cut down.",
    );
  });
  test("says where a share is rounded down", () => {
    const start = text.indexOf("as sent and with the sender rule");
    expect(text.slice(start, text.indexOf("\n\n**", start))).toContain("rounded down");
  });
  test("another tool, such as a small model, needs nothing but its results", () => {
    expect(text).toContain("| A small model");
    expect(text).toContain("- **A small model**, version 1.0, MIT.");
    expect(text).toContain("These say that they read Hindi: A small model.");
    // The report must never depend on the code of a tool.
    for (const name of ["report", "page", "gate"]) {
      const code = readFileSync(new URL(`../src/bench/${name}.ts`, import.meta.url), "utf8");
      const imports = code.match(/^import [^;]+;/gm) ?? [];
      expect(imports.length).toBeGreaterThan(0);
      for (const line of imports) {
        if (/tools(?:\.ts|\/)/.test(line)) expect(line).toMatch(/^import type /);
      }
    }
  });
  test("passes the scan of public text", () => {
    expect(checkPublicText("results/report.md", text, "generated")).toEqual([]);
  });
  test("waits for checked labels, and names no tool then", () => {
    const rule = text.slice(text.indexOf("## Is a model"), text.indexOf("## Our public"));
    expect(rule).toContain("**No answer yet.**");
    expect(rule).not.toMatch(/Tool a|small model/);
    expect(rule).toContain("No tool can prove 92%");
  });
  test("gives the answer once a person has checked them", () => {
    const checked = { ...all, statuses: statuses({ state: "checked" }) };
    const page = reportPage(summarise(checked, []), checked.statuses);
    expect(page).toContain("**We don't train a model");
    expect(page).toContain("Tool a reads 100.0% right");
    // The as-sent score sits beside the headline, and a table publishes both and the rescued count.
    expect(page).toContain("With the senders exactly as sent");
    expect(page).toContain("As sent");
    expect(page).toContain("Rescued by the rule");
    expect(page).toMatch(/have a sender ending in -T/);
    const weak = resultsOf({ dev: messages }, [[info("a"), knows("p1")]], {
      statuses: statuses({ state: "checked" }),
    });
    expect(reportPage(summarise(weak, []), weak.statuses)).toContain("**We train a model.**");
    // The small models are among the tools that the rule waits for.
    expect(summarise(checked).gate.state).toBe("waiting");
  });
  test("the rule looks at English and Hinglish alone", () => {
    const list = [...messages, ...names("h", 20).map((id) => payment(id, { lang: "hi" }))];
    const results = resultsOf(
      { dev: list },
      [[info("a"), (message, s) => (message.lang === "hi" ? NOTHING : perfect(message, s))]],
      { statuses: statuses({ state: "checked" }) },
    );
    expect(summarise(results, []).gate).toMatchObject({ state: "do-not-train", coreExact: 1 });
  });
  test("it decides on the English and Hinglish labels, even while Hindi is unchecked", () => {
    const results = resultsOf({ dev: messages }, [[info("a"), perfect]], {
      statuses: {
        all: status({ state: "partly" }),
        both: status({ state: "checked" }),
        hi: status({ state: "generated" }),
      },
    });
    expect(summarise(results, []).gate.state).toBe("do-not-train");
  });
});

describe("the code that the tools were measured with", () => {
  const some = resultsOf({ dev: messages, "scam-text": others }, [
    [info("a"), perfect],
    [info("b", { label: "Small" }), perfect],
    [info("c", { label: "Small, cut down" }), knows("p1")],
  ]);
  const summary = summarise(some);
  /** The page, if the code for some of the three is another one now. */
  const pageWith = (...changed: string[]) => {
    const code = ["a", "b", "c"].map((id) => [
      id,
      { version: id.repeat(64), hasChanged: changed.includes(id) },
    ]);
    return reportPage(summary, some.statuses, { code: Object.fromEntries(code) });
  };
  test("is named for each of them", () => {
    const page = pageWith();
    expect(page).toContain(
      "- **Tool a**, version 1.0, MIT. Reports: direction, amount, account, counterparty. Code: `aaaaaaaa`.",
    );
    expect(page).toContain("- **Small, cut down**");
    expect(page).toContain("Code: `cccccccc`.");
    expect(page).toContain("**Code** names the version of the code");
    // Results without a hash have nothing to name.
    expect(reportPage(summary, some.statuses)).not.toMatch(/Code:|\*\*Code\*\*/);
  });
  test("isn't spoken of beside the figures for as long as it is the same", () => {
    expect(pageWith()).not.toContain("changed since");
    expect(reportPage(summary, some.statuses)).not.toContain("changed since");
  });
  test.each([
    [
      ["b"],
      "The code for Small has changed since it was measured, so its figures may be different now.",
    ],
    [
      ["b", "c"],
      "The code for these tools has changed since they were measured, so their figures may be different now: Small; Small, cut down.",
    ],
    [
      ["a", "b", "c"],
      "The code for all tools has changed since they were measured, so their figures may be different now.",
    ],
  ])(
    "if that of %j has changed, one sentence says so before any figure and under every table",
    (changed, sentence) => {
      const page = pageWith(...changed);
      // The line on the labels comes first.
      const under = page
        .split("\n\n")
        .flatMap((part, i, parts) => (part.startsWith("| ") ? [parts[i + 2]] : []));
      expect(under.length).toBeGreaterThan(10);
      expect(new Set(under)).toEqual(new Set([sentence]));
      expect(page.slice(0, page.indexOf("## "))).toContain(sentence);
      expect(page.split("changed since")).toHaveLength(under.length + 2);
    },
  );
});

describe("outcomes that don't belong are refused", () => {
  const tool = info("a");
  const results = resultsOf({ dev: messages }, [[tool, perfect]]);
  const { index, outcomes } = results.sets.dev as Results["sets"][string];
  const check = (over: { manifest?: object; outcomes?: object[] } = {}) =>
    assertBelongs(
      { ...results.manifest, ...over.manifest },
      "dev",
      tool,
      index,
      (over.outcomes ?? outcomes.a) as NonNullable<typeof outcomes.a>,
    );
  const [first] = outcomes.a ?? [];
  const whole = first as NonNullable<typeof first>;
  test("those of this run are taken", () => {
    expect(() => check()).not.toThrow();
  });
  test.each<[string, Parameters<typeof check>[0]]>([
    ["other messages or labels", { manifest: { runs: { dev: { a: `x${MARK.slice(1)}` } } } }],
    ["other messages or labels", { manifest: { runs: {} } }],
    ["another tool or version", { outcomes: [{ ...first, version: "2.0" }] }],
    ["another tool or version", { outcomes: [{ ...first, tool: "b" }] }],
    ["isn't in the set", { outcomes: [{ ...first, id: "z" }] }],
    ["twice", { outcomes: [first as object, first as object] }],
    // Impossible outcomes that a regenerated file could hold, each worked out rather than trusted.
    ["fields don't bear out", { outcomes: [{ ...first, right: false }] }],
    ["sender rule that doesn't fit", { outcomes: [{ ...first, rule: "ending" }] }],
    ["second try for a reading that wasn't late", { outcomes: [{ ...first, again: true }] }],
    // A field marked not-offered that the tool does offer (right stays consistent with the fields).
    [
      "don't match the fields the tool offers",
      {
        outcomes: [
          { ...whole, right: false, fields: { ...whole.fields, counterparty: "not-offered" } },
        ],
      },
    ],
  ])("%s", (reason, over) => {
    expect(() => check(over)).toThrow(reason);
  });

  describe("a tool that offers less in some of its answers", () => {
    // By its readme omoi only counts credits: it gives no amount and no name, and no name for a reversal.
    const omoi = info("omoi", { offered: ["direction", "amountPaise", "counterparty"] });
    const run = resultsOf({ dev: messages }, [[omoi, perfect]]);
    const [one] = run.sets.dev?.outcomes.omoi ?? [];
    const checkFields = (gaps: Partial<Record<Field, FieldResult>>, of = omoi) =>
      assertBelongs(run.manifest, "dev", of, index, [
        { ...one, right: false, fields: { ...one?.fields, ...gaps } } as NonNullable<typeof one>,
      ]);
    const none = "not-offered" as const;
    test("is taken as it documents itself", () => {
      expect(() => checkFields({ accountTail: none })).not.toThrow();
      expect(() => checkFields({ accountTail: none, counterparty: none })).not.toThrow();
      const credit = { accountTail: none, counterparty: none, amountPaise: none };
      expect(() => checkFields(credit)).not.toThrow();
    });
    test.each<[string, Partial<Record<Field, FieldResult>>]>([
      ["an amount alone", { accountTail: none, amountPaise: none }],
      ["a direction", { accountTail: none, direction: none }],
      ["a result for a field that it never offers", { accountTail: "wrong" }],
    ])("but %s is refused", (_, gaps) => {
      expect(() => checkFields(gaps)).toThrow("don't match the fields the tool offers");
    });
  });
});

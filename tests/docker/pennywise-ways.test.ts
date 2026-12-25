/**
 * PennyWise has two ways to read a message without a sender. We publish one of them, and docs/method.md says what the other
 * would give. This counts both again, in the real container. Needs the image, like the tests beside it.
 *
 * It is the one test here that shows a tool our public messages. It was written after the results were known, and nothing is
 * chosen by it. The messages by other people are read at run time and never committed. If it fails, it names no text or value.
 */
import { beforeAll, describe, expect, test } from "vitest";
import { fetchPinned } from "../../scripts/pinned.ts";
import { toolSource } from "../../scripts/tool-source.ts";
import { type BenchOutcome, benchOutcome } from "../../src/bench/outcomes.ts";
import { readOutcomes } from "../../src/bench/run.ts";
import { type BenchSet, loadDev, loadOutside } from "../../src/bench/sets.ts";
import { PENNYWISE_WAYS } from "../../src/bench/why.ts";
import { toolInput } from "../../src/core/tool.ts";
import { FIELDS, type Reading } from "../../src/core/types.ts";
import { SET_NAMES, SETS } from "../../src/external/load.ts";
import { inContainer, jvmTools } from "../../src/tools/jvm.ts";
import { FIRST_CHECK } from "../fixtures/pennywise.ts";

const info = jvmTools.find(({ id }) => id === "pennywise");
if (info === undefined) throw new Error("PennyWise isn't connected");
/** The name of each way in adapters/jvm. */
const WAYS = { asPublished: "pennywise", asAndroid: "pennywise-shared-text" };
type Way = keyof typeof WAYS;

let sets: BenchSet[] = [];
/** What each way makes of all messages, with and without their sender, in the order of the sets. */
const readings = {} as Record<Way, Record<"withSender" | "withoutSender", Reading[]>>;
const messages = () => sets.flatMap((set) => set.messages);
const isPayment = (outcome: { gold: { direction: string } }) => outcome.gold.direction !== "none";

beforeAll(async () => {
  for (const name of SET_NAMES) await fetchPinned(SETS[name].source, SETS[name].file);
  sets = [loadDev(), ...SET_NAMES.map((name) => loadOutside(name))];
  for (const [way, id] of Object.entries(WAYS)) {
    const tool = inContainer({ ...info, id });
    const read = (withSender: boolean) =>
      Promise.all(messages().map((message) => tool.read(toolInput(message, { withSender }))));
    readings[way as Way] = { withSender: await read(true), withoutSender: await read(false) };
    await tool.close();
  }
});

const outcomesOf = (way: Way): BenchOutcome[] =>
  messages().map((message, i) =>
    benchOutcome(message, {
      tool: info.id,
      version: info.version,
      withSender: false,
      reading: readings[way].withoutSender[i] as Reading,
    }),
  );

describe("PennyWise without a sender", () => {
  test("the way that we publish gives the same outcome here as in the run, for every message", () => {
    const inTheRun = new Map(
      sets.flatMap(({ name }) =>
        readOutcomes("results", name, info.id)
          .filter(({ withSender, label }) => !withSender && label === "guide")
          .map(({ id, right, fields }) => [id, JSON.stringify({ right, fields })] as const),
      ),
    );
    const other = outcomesOf("asPublished").filter(
      ({ id, right, fields }) => inTheRun.get(id) !== JSON.stringify({ right, fields }),
    );
    expect(other.map(({ id }) => id)).toEqual([]);
  });
  test.each(Object.keys(WAYS) as Way[])("%s: as many are right as docs/method.md says", (way) => {
    const outcomes = outcomesOf(way);
    const list = messages().map((message, i) => ({ message, right: outcomes[i]?.right === true }));
    const count = (of: typeof list) => ({
      messages: of.length,
      [way]: of.filter(({ right }) => right).length,
    });
    const ours = list.filter(({ message: { split, lang } }) => split === "dev" && lang !== "hi");
    const paid = list.filter(({ message }) => isPayment(message));
    expect(PENNYWISE_WAYS.ours).toMatchObject(count(ours));
    expect(PENNYWISE_WAYS.ourPayments).toMatchObject(
      count(ours.filter(({ message }) => isPayment(message))),
    );
    expect(PENNYWISE_WAYS.otherPayments).toMatchObject(
      count(paid.filter(({ message }) => message.split !== "dev")),
    );
  });
  test("with a sender, both ways give the same answer", () => {
    const { asPublished, asAndroid } = readings;
    const other = messages().filter((message, i) => {
      const [one, two] = [asPublished.withSender[i], asAndroid.withSender[i]];
      return message.sender !== "" && FIELDS.some((field) => one?.[field] !== two?.[field]);
    });
    expect(other.map(({ id }) => id)).toEqual([]);
    expect(messages().some(({ sender }) => sender !== "")).toBe(true);
  });
});

test("the words of its first check are those in its source", async () => {
  const { files } = await toolSource("PennyWise");
  const [, code = ""] =
    [...files].find(([path]) => path.endsWith("/parser/core/bank/BankParser.kt")) ?? [];
  const list = /val transactionKeywords = listOf\(([^)]*)\)/.exec(code)?.[1] ?? "";
  expect(list.match(/"[^"]+"/g)?.map((word) => word.slice(1, -1))).toEqual([...FIRST_CHECK]);
});

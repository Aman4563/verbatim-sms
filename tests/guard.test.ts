/** A crash is a wrong answer: a tool that throws or hangs is recorded with its reason, and the run goes on. */
import { Worker } from "node:worker_threads";
import { afterEach, describe, expect, test, vi } from "vitest";
import { lenientCounterparty, scoreMessage } from "../src/core/score.ts";
import { readBothWays, SetupError, toolInput } from "../src/core/tool.ts";
import type { Gold, Message, Reading } from "../src/core/types.ts";
import { type GuardedTool, guarded, LIMIT_MS } from "../src/tools/guard.ts";
import { tools } from "../src/tools/registry.ts";
import { tools as badTools } from "./fixtures/bad-tools.ts";

const message = (text: string): Message => ({
  id: "x",
  split: "none",
  family: "x",
  root: "x",
  bank: "x",
  reservedBank: false,
  lang: "en",
  kind: "x",
  sender: "VM-EXMPBK-T",
  receivedOn: "2026-01-05",
  gold: { direction: "none", amountPaise: null, accountTail: [], counterparty: [], spans: {} },
  origin: "test",
  text,
});
const none = message("").gold;
const payment: Gold = {
  ...none,
  direction: "debit",
  amountPaise: 100,
  accountTail: ["4521"],
  counterparty: [],
};

const module = new URL("./fixtures/bad-tools.ts", import.meta.url);
const open: GuardedTool[] = [];
function bad(id: string, limitMs = 300): GuardedTool {
  const tool = badTools.find((item) => item.id === id);
  if (tool === undefined) throw new Error(`no bad tool is called ${id}`);
  const made = guarded(tool, { module, limitMs });
  open.push(made);
  return made;
}
afterEach(async () => {
  vi.restoreAllMocks();
  for (const tool of open.splice(0)) await tool.close();
});

/** The one case where "nothing" is the right answer must not reward a tool that gave none. */
function expectWrong(reading: Reading): void {
  for (const gold of [none, payment]) {
    const score = scoreMessage(gold, reading);
    expect(score.coreExact).toBe(false);
    expect(score.blockedBy).toContain("direction");
    expect(score.notes).toEqual([`no answer: ${reading.failed}`]);
    expect(Object.values(score.fields)).not.toContain("right");
    expect(lenientCounterparty(gold, reading)).not.toBe("right");
  }
}

test("the limit is 2 seconds", () => expect(LIMIT_MS).toBe(2000));

test.each([
  ["throws", "threw TypeError"],
  ["rejects", "threw RangeError"],
  ["never-ends", "gave no answer in 0.3 seconds"],
  ["never-answers", "gave no answer in 0.3 seconds"],
  ["exits", "crashed"],
  ["fails-later", "crashed"],
  ["gives-a-function", "threw DataCloneError"],
  ["gives-nothing", "gave no reading"],
  ["gives-null", "gave no reading"],
])("a tool that %s is wrong, with its reason", async (id, reason) => {
  const reading = await bad(id).read(toolInput(message("secret words")));
  expect(reading.failed).toBe(reason);
  expect(JSON.stringify(reading)).not.toContain("secret");
  expectWrong(reading);
});

test("getting ready isn't part of a tool's time, and is done once", async () => {
  const tool = bad("slow-to-load");
  for (const text of ["a", "b"]) {
    const reading = await tool.read(toolInput(message(text)));
    expect(reading.failed).toBeUndefined();
    expect(reading.amountPaise).toBe(1);
  }
});

test("a tool that can't get ready stops the run, and says why", async () => {
  const reading = bad("does-not-load").read(toolInput(message("a")));
  await expect(reading).rejects.toThrow(SetupError);
  await expect(reading).rejects.toThrow("a file is missing");
});

test("after a hang the next message is read", async () => {
  const tool = bad("never-ends");
  const [first, second] = await Promise.all([
    tool.read(toolInput(message("go"))),
    tool.read(toolInput(message("stop"))),
  ]);
  expect(first.failed).toBeDefined();
  expect(second).toMatchObject({ direction: "debit", amountPaise: 100 });
  expect(second.failed).toBeUndefined();
});

test("a tool that hangs is stopped, not left running", async () => {
  const stop = vi.spyOn(Worker.prototype, "terminate");
  await bad("never-ends").read(toolInput(message("go")));
  expect(stop).toHaveBeenCalledTimes(1);
});

test("messages wait for their turn", async () => {
  const tool = bad("hates-company", 2000);
  // The worker must be there already, or each message could start one for itself.
  await tool.read(toolInput(message("")));
  const all = ["a", "b", "c"].map((text) => tool.read(toolInput(message(text))));
  for (const reading of await Promise.all(all)) expect(reading.failed).toBeUndefined();
});

test("an error that comes after the answer isn't blamed on the next message", async () => {
  const tool = bad("throws-after-its-answer", 2000);
  const first = tool.read(toolInput(message("first")));
  const second = tool.read(toolInput(message("second")));
  expect((await first).failed).toBeUndefined();
  expect((await second).failed).toBeUndefined();
  // Also if it comes while no message is being read.
  await tool.read(toolInput(message("first")));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect((await tool.read(toolInput(message("second")))).failed).toBeUndefined();
});

test("one worker reads many messages, also after a throw. A hang costs only its own message", async () => {
  const tool = bad("counts", 1000);
  const ask = async (text: string) => {
    const { failed, amountPaise } = await tool.read(toolInput(message(text)));
    return failed ?? amountPaise;
  };
  const seen: unknown[] = [];
  for (const text of ["a", "b", "throw", "c", "hang", "d", "e"]) seen.push(await ask(text));
  // The count starts again in a new worker.
  expect(seen).toEqual([1, 2, "threw TypeError", 3, "gave no answer in 1 seconds", 1, 2]);
});

test("a reading that is missing counts as a crash without the guard too", async () => {
  for (const id of ["gives-nothing", "gives-null"]) {
    const tool = badTools.find((item) => item.id === id);
    if (tool === undefined) throw new Error("no such tool");
    const { withSender, withoutSender } = await readBothWays(tool, message(""));
    for (const reading of [withSender, withoutSender]) {
      expect(reading.failed).toBe("gave no reading");
      expectWrong(reading);
    }
  }
});

test("a tool that throws doesn't stop a run without the guard either", async () => {
  const tool = badTools.find(({ id }) => id === "throws");
  if (tool === undefined) throw new Error("no such tool");
  const { withSender, withoutSender } = await readBothWays(tool, message("secret words"));
  for (const reading of [withSender, withoutSender]) {
    expect(reading.failed).toBe("threw TypeError");
    expectWrong(reading);
  }
});

test("a tool that can't be loaded stops the run, because that is our mistake", async () => {
  const [tool] = tools;
  if (tool === undefined) throw new Error("no tools");
  const lost = guarded(tool, { module });
  const reading = readBothWays(lost, message(""));
  await expect(reading).rejects.toThrow("no tool is called");
  await expect(reading).rejects.toBeInstanceOf(SetupError);
  await lost.close();
});

describe("behind the guard", () => {
  test.each(tools)("$id gives the same reading", async (tool) => {
    const safe = guarded(tool);
    open.push(safe);
    const input = toolInput({
      ...message("Rs.250.00 debited from A/c XX1234 on 12-07-26 to ASHA STORES. Ref 600000000001"),
      sender: "VM-HDFCBK-T",
    });
    expect(await safe.read(input)).toEqual(await tool.read(input));
  });

  test.each(tools)(
    "$id reads many messages in a row, with and without the sender",
    async (tool) => {
      const safe = guarded(tool);
      open.push(safe);
      const warnings: string[] = [];
      const warned = ({ name }: Error) => warnings.push(name);
      process.on("warning", warned);
      for (let i = 1; i <= 15; i += 1) {
        const sms = {
          ...message(
            `Rs.${i}.00 debited from A/c XX1234 on 12-07-26 to ASHA STORES. Ref 600000000001`,
          ),
          sender: "VM-HDFCBK-T",
        };
        const readings = await readBothWays(safe, sms);
        expect(readings).toEqual(await readBothWays(tool, sms));
        expect(readings.withSender.failed).toBeUndefined();
        expect(readings.withoutSender.failed).toBeUndefined();
      }
      process.off("warning", warned);
      // Listeners that pile up on a worker make Node warn after ten.
      expect(warnings).toEqual([]);
    },
  );
});

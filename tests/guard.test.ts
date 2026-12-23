/** A crash is a wrong answer: a tool that throws or hangs is recorded with its reason, and the run goes on. */
import { afterEach, describe, expect, test } from "vitest";
import { lenientCounterparty, scoreMessage } from "../src/core/score.ts";
import { readBothWays, toolInput } from "../src/core/tool.ts";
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
])("a tool that %s is wrong, with its reason", async (id, reason) => {
  const reading = await bad(id).read(toolInput(message("secret words")));
  expect(reading.failed).toBe(reason);
  expect(JSON.stringify(reading)).not.toContain("secret");
  expectWrong(reading);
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
  await expect(lost.read(toolInput(message("")))).rejects.toThrow("no tool is called");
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
});

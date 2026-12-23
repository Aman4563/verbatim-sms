import { expect, test } from "vitest";
import { readBothWays, type Tool, toolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { CHECK_COLUMNS, labelSheet, toCsv } from "../src/messages/label-sheet.ts";

const messages = build(DEV_FAMILIES, DEV_SEED);

const empty: Reading = {
  direction: "none",
  amountPaise: null,
  accountTail: null,
  counterparty: null,
  offered: [],
};
const made = (read: Tool["read"]): Tool => ({
  id: "made",
  label: "Made for this test",
  version: "1",
  licence: "none",
  hostable: false,
  phoneSized: true,
  offered: [],
  claimsHindi: false,
  read,
});

test("a tool gets the sender and the text, and nothing that gives the answer away", () => {
  for (const message of messages) {
    const input = toolInput(message);
    expect(Reflect.ownKeys(input).sort()).toEqual(["sender", "text"]);
    expect(input).toEqual({ sender: message.sender, text: message.text });
    expect(Object.isFrozen(input)).toBe(true);
  }
});

test("the sender can be left out", () => {
  const [message] = messages;
  if (message === undefined) throw new Error("no messages");
  expect(toolInput(message, { withSender: false })).toEqual({ sender: null, text: message.text });
});

test("a message that came without a sender gives none, not an empty one", () => {
  const [message] = messages;
  if (message === undefined) throw new Error("no messages");
  expect(toolInput({ ...message, sender: "" })).toEqual({ sender: null, text: message.text });
});

test("every message is read with and without its sender", async () => {
  const [message] = messages;
  if (message === undefined) throw new Error("no messages");
  const seen: (string | null)[] = [];
  const tool = made(({ sender }) => {
    seen.push(sender);
    return { ...empty, direction: sender === null ? "none" : "debit" };
  });
  const readings = await readBothWays(tool, message);
  expect(seen).toEqual([message.sender, null]);
  expect(readings.withSender.direction).toBe("debit");
  expect(readings.withoutSender.direction).toBe("none");
});

test("the types refuse a whole message, or an input built by hand", () => {
  const [message] = messages;
  if (message === undefined) throw new Error("no messages");
  const tool = made((input) => {
    // @ts-expect-error A tool can't ask for the ID.
    void input.id;
    return empty;
  });
  expect(tool.read(toolInput(message))).toBeDefined();
  // @ts-expect-error A message holds its label.
  void (() => tool.read(message));
  // @ts-expect-error Only toolInput makes an input.
  void (() => tool.read({ sender: "VM-HDFCBK-T", text: "hello" }));
});

test("the sheet for label checkers is shuffled and gives nothing away", () => {
  const sheet = labelSheet(messages);
  for (const row of sheet) expect(Object.keys(row)).toEqual(["number", "sender", "text"]);
  expect(sheet.map(({ number }) => number)).toEqual(messages.map((_, i) => i + 1));
  expect(sheet.map(({ text }) => text).sort()).toEqual(messages.map(({ text }) => text).sort());
  // Messages of one family don't stand together.
  const familyOf = new Map(messages.map(({ text, family }) => [text, family]));
  const next = sheet.filter(
    ({ text }, i) => familyOf.get(text) === familyOf.get(sheet[i + 1]?.text ?? ""),
  );
  expect(next.length).toBeLessThan(messages.length / 20);
  expect(labelSheet(messages)).toEqual(sheet);
});

test("the sheet as CSV has empty columns for the answers, and no ID, kind or root", () => {
  const csv = toCsv(labelSheet(messages));
  expect(csv.split("\r\n")[0]).toBe(CHECK_COLUMNS.join(","));
  for (const { id, root } of messages) {
    expect(csv).not.toContain(id);
    if (root.includes("-")) expect(csv).not.toContain(root);
  }
  expect(toCsv([{ number: 1, sender: "VM-A-T", text: 'one "two"\nthree, four' }])).toContain(
    '1,VM-A-T,"one ""two""\nthree, four",,,,,',
  );
});

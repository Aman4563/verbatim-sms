/** A tool that refuses a sender hasn't missed anything, so the page says that it refused. It asks the tool itself. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import type { Summary } from "../src/bench/report.ts";
import { type Tool, toolInput } from "../src/core/tool.ts";
import type { Message } from "../src/core/types.ts";
import { pickSamples } from "../web/samples.ts";
import { TOOLS } from "../web/tools.ts";

const ROOT = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");
const { tools } = JSON.parse(read("results/summary.json")) as Summary;
const messages = read("data/dev.jsonl")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);

const asked = await Promise.all(
  TOOLS.map(async ({ file, name, knows }) => {
    const tool = ((await import(join(ROOT, file))) as Record<string, Tool>)[name] as Tool;
    const { knownBanks } = tools.find(({ id }) => id === tool.id) ?? { knownBanks: null };
    const ask =
      knows === undefined
        ? null
        : ((await import(join(ROOT, knows))) as {
            knows: (sender: string) => boolean | Promise<boolean>;
          });
    return { tool, knownBanks, ask };
  }),
);
const refusing = asked.flatMap(({ tool, knownBanks, ask }) =>
  ask === null ? [] : [{ tool, knownBanks: knownBanks ?? [], knows: ask.knows }],
);

it("asks exactly the tools that know only some banks", () => {
  for (const { tool, knownBanks, ask } of asked)
    expect({ id: tool.id, asks: ask !== null }).toEqual({
      id: tool.id,
      asks: knownBanks !== null,
    });
  expect(refusing).toHaveLength(3);
});

it("gets no reading from a tool that refuses the sender", async () => {
  for (const { tool, knows } of refusing) {
    let refused = 0;
    for (const message of messages) {
      const input = toolInput(message);
      if (input.sender === null || (await knows(input.sender))) continue;
      refused += 1;
      const { direction, amountPaise, accountTail, counterparty, failed } = await tool.read(input);
      expect({ direction, amountPaise, accountTail, counterparty, failed }).toEqual({
        direction: "none",
        amountPaise: null,
        accountTail: null,
        counterparty: null,
        failed: undefined,
      });
    }
    expect(refused).toBeGreaterThan(100);
  }
});

it("says of our samples that a tool doesn't know the bank only if the benchmark says so too", async () => {
  for (const { bank, sender } of pickSamples(messages))
    for (const { tool, knownBanks, knows } of refusing)
      expect({ id: tool.id, bank, isKnown: await knows(sender) }).toEqual({
        id: tool.id,
        bank,
        isKnown: knownBanks.includes(bank),
      });
});

it("reads each bank of the benchmark's list, and refuses all others", async () => {
  const wrong: string[] = [];
  for (const { bank, sender } of messages) {
    // A person's number, or a name that no bank registered.
    if (!/^[A-Z]{2}-[A-Z]+-[ST]$/.test(sender)) continue;
    for (const { tool, knownBanks, knows } of refusing)
      if ((await knows(sender)) !== knownBanks.includes(bank))
        wrong.push(`${tool.id} ${bank} ${sender}`);
  }
  expect([...new Set(wrong)]).toEqual([]);
});

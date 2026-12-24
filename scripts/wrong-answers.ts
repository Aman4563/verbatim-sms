/**
 * Write 20 wrong answers of each tool to .cache/wrong-answers, each with its message and its label, to compare them
 * with the label guide. src/bench/draw.ts draws them from results/, and the tools read only those messages again.
 *
 * The files hold other people's texts, so they stay on this computer. What is printed has none.
 *
 * Usage: node scripts/wrong-answers.ts [--tool ID]... [--results FOLDER]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { drawn, wrongOnOffered } from "../src/bench/draw.ts";
import { countAll } from "../src/bench/report.ts";
import { readOutcomes } from "../src/bench/run.ts";
import { otherSender } from "../src/bench/senders.ts";
import { loadOpen, OPEN_SETS } from "../src/bench/sets.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { readBothWays } from "../src/core/tool.ts";

const ROOT = join(import.meta.dirname, "..");
const FOLDER = join(ROOT, ".cache", "wrong-answers");

const { values } = parseArgs({
  options: { tool: { type: "string", multiple: true }, results: { type: "string" } },
});
const results = values.results ?? join(ROOT, "results");
const sets = OPEN_SETS.map((name) => ({ ...loadOpen(name), name }));
mkdirSync(FOLDER, { recursive: true });
for (const entry of ENTRIES) {
  const { id } = entry.info;
  // The dozen lines are ours, so there is no adapter to be wrong.
  if (values.tool === undefined ? id === "naive" : !values.tool.includes(id)) continue;
  const read = sets.map((set) => {
    const outcomes = readOutcomes(results, set.name, id);
    return { set, outcomes, wrong: wrongOnOffered(set.index, outcomes) };
  });
  const own = read.filter(({ set }) => set.name === "dev").flatMap(({ wrong }) => wrong);
  const outside = read.filter(({ set }) => set.name !== "dev").flatMap(({ wrong }) => wrong);
  const ids = drawn(id, { own, outside });
  const tool = entry.open({ silent: true });
  const parts: string[] = [];
  try {
    for (const [i, wanted] of ids.entries()) {
      const found = read.find(({ set }) => set.index.some((item) => item.id === wanted));
      const message = found?.set.messages.find((item) => item.id === wanted);
      const item = found?.set.index.find((one) => one.id === wanted);
      if (found === undefined || message === undefined || item === undefined) {
        throw new Error(`${wanted} isn't in any set`);
      }
      const [one] = countAll([item], found.outcomes, { label: "guide", withSender: true });
      const counted = one?.counted;
      const sender =
        counted?.helped == null
          ? message.sender
          : (otherSender(message.sender)?.sender ?? message.sender);
      const { withSender: answer } = await readBothWays(tool, { ...message, sender });
      const { direction, amountPaise, accountTail, counterparty } = message.gold;
      parts.push(
        [
          `${i + 1}. ${wanted} (${found.set.name}, ${message.lang}), sender: ${sender || "none"}`,
          message.text,
          `label:  ${JSON.stringify({ direction, amountPaise, accountTail, counterparty })}`,
          `answer: ${JSON.stringify({ ...answer, offered: undefined })}`,
          `fields: ${JSON.stringify(counted?.outcome.fields)}`,
        ].join("\n"),
      );
    }
  } finally {
    await tool.close();
  }
  writeFileSync(join(FOLDER, `${id}.txt`), `${parts.join("\n\n")}\n`);
  console.log(
    `${id}: ${ids.length} of ${own.length + outside.length} wrong answers written to .cache/wrong-answers`,
  );
}

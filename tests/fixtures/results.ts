/** Made-up results for the tests of the report. No tool gave these answers. */

import { type BenchOutcome, benchOutcome, type Run } from "../../src/bench/outcomes.ts";
import type { Results, Statuses } from "../../src/bench/report.ts";
import { otherSender } from "../../src/bench/senders.ts";
import type { BenchSetName } from "../../src/bench/sets.ts";
import type { ToolInfo } from "../../src/bench/tools.ts";
import type { Status } from "../../src/check/status.ts";
import type { Message, Reading } from "../../src/core/types.ts";
import { indexed } from "./bench.ts";

export const MARK = "m".repeat(64);

export const status = (over: Partial<Status> = {}): Status => ({
  state: "generated",
  finished: false,
  checked: 0,
  total: 360,
  corrected: 0,
  dropped: 0,
  seededCaught: 0,
  seededTotal: 0,
  firstRoundRate: null,
  caughtByUnsure: 0,
  repeated: false,
  repeatCaught: 0,
  repeatTotal: 0,
  parts: [],
  ...over,
});
export const statuses = (over: Partial<Status> = {}): Statuses => ({
  all: status(over),
  both: status(over),
  hi: status(over),
});

/** What a made-up tool answers to a message with some sender, or with null for none. */
export type Answer = (message: Message, sender: string | null) => Reading;

/** The outcomes that a run would write for these messages. */
export function outcomesOf(
  messages: Message[],
  tool: ToolInfo,
  answer: Answer,
  more: Partial<Run> = {},
): BenchOutcome[] {
  return messages.flatMap((message) => {
    const other = otherSender(message.sender);
    const run = (withSender: boolean, reading: Reading, rest: Partial<Run> = {}) =>
      benchOutcome(message, {
        tool: tool.id,
        version: tool.version,
        withSender,
        reading,
        ...(tool.marks ? { marks: tool.marks } : {}),
        ...more,
        ...rest,
      });
    return [
      run(true, answer(message, message.sender || null)),
      ...(other ? [run(true, answer(message, other.sender), { rule: other.rule })] : []),
      run(false, answer(message, null)),
    ];
  });
}

/** Results of a whole run over some sets. */
export function resultsOf(
  sets: Partial<Record<BenchSetName, Message[]>>,
  tools: [ToolInfo, Answer][],
  over: Partial<Results> = {},
): Results {
  const infos = tools.map(([info]) => info);
  const ids = infos.map(({ id }) => id);
  const each = <T>(of: (name: string, messages: Message[]) => T) =>
    Object.fromEntries(
      Object.entries(sets).map(([name, messages]) => [name, of(name, messages)] as const),
    );
  return {
    manifest: {
      tools: infos,
      sets: each((_, messages) => ({
        messages: MARK,
        count: messages.length,
        leftOut: 0,
        labels: ["guide" as const],
        tools: ids,
      })),
      runs: each(() =>
        Object.fromEntries(
          ids.map((id) => [id, { messages: MARK, common: "c", code: id, digest: "d" }]),
        ),
      ),
    },
    sets: each((name, messages) => {
      const own = messages.map((message) => ({ ...message, split: name }));
      const isOwn = name === "dev" || name === "sealed";
      return {
        index: own.map((message) => {
          const { family, kind, bank, ...rest } = indexed(message);
          return isOwn ? { ...rest, family, kind, bank } : rest;
        }) as Results["sets"][string]["index"],
        outcomes: Object.fromEntries(
          tools.map(([info, answer]) => [info.id, outcomesOf(own, info, answer)]),
        ),
      };
    }),
    statuses: statuses(),
    ...over,
  };
}

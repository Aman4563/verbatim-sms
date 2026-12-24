/** The authors' own code to compare our adapters with: their tokenizers in Python, and the demo page of IndicFin-Edge v2. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { plainDigits } from "../src/core/digits.ts";
import { cachedFile } from "../src/external/load.ts";
import type { Answer } from "../src/tools/indicfin.ts";
import { fetchPinned } from "./pinned.ts";

const ROOT = join(import.meta.dirname, "..");
const DEMO = ["The demo page of IndicFin-Edge v2", "app.js"] as const;
/** IndicFin-Edge v2 fills every message up to this many pieces. */
export const LENGTH = 128;

/** Runs the tasks of tools/reference.py, which says what each one takes and gives. Python is `python`. */
export function reference(tasks: ({ do: string } & Record<string, unknown>)[]): unknown[] {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  const folder = mkdtempSync(join(ROOT, ".cache", "reference-"));
  const [asked, answered] = [join(folder, "tasks.json"), join(folder, "answers.json")];
  try {
    writeFileSync(asked, JSON.stringify(tasks));
    execFileSync("python", [join(ROOT, "tools", "reference.py"), asked, answered]);
    return JSON.parse(readFileSync(answered, "utf8"));
  } finally {
    rmSync(folder, { recursive: true });
  }
}

/** A line for the log about a comparison: no text of a message. If it went wrong, the script fails and stops its job. */
export function sayCheck(line: string, isRight: boolean): void {
  console.log(`check: ${line}`);
  if (!isRight) process.exitCode = 1;
}

/** The same with counts. All must be the same, and there must be something to compare. */
export const sayCount = (id: string, same: number, of: number, what: string): void =>
  sayCheck(`${id}, ${same} of ${of} ${what}`, same === of && of > 0);

/** The words of a text, the pieces of all words, and the word of each piece, as tools/reference.py gives them. */
export type Cut = [words: string[], ids: number[], wordIds: (number | null)[]];

/** The same in two lines: the words, and each piece as "word:piece". */
export const inTwoLines = ([words, ids, wordIds]: Cut) => ({
  words: words.join(" "),
  pieces: ids.map((id, i) => `${wordIds[i] ?? "-"}:${id}`).join(" "),
});

/** A score for each kind of message, and for every piece one for each label. */
export interface Scores {
  kinds: number[];
  labels: number[][];
}

/**
 * How the demo page reads the scores of its model. Its code runs apart from this program. It gets plain digits, because
 * JavaScript takes only these for digits, and the author's Python code those of every script.
 */
export async function demoPage(names: { kinds: readonly string[]; labels: readonly string[] }) {
  await fetchPinned(...DEMO);
  const page = createContext({ console: { log() {}, warn() {}, error() {} } });
  runInContext(readFileSync(cachedFile(...DEMO).path, "utf8"), page);
  const demo = runInContext("__IndicFinEdge", page);
  return ([words, , wordIds]: Cut, { kinds, labels }: Scores): Answer => {
    const { label, amount, merchant, account } = demo.postprocessOutputs({
      tokens: words.map(plainDigits),
      wordIds: [...wordIds],
      taskType: "notification",
      notifLogits: kinds,
      voiceLogits: [0],
      bioLogits: labels,
      notifLabels: names.kinds,
      voiceLabels: ["none"],
      bioTagsVocab: names.labels,
    });
    const directions: Record<string, Answer["direction"]> = { EXPENSE: "debit", INCOME: "credit" };
    return { direction: directions[label] ?? "none", amount, merchant, account };
  };
}

/** Whether our answer is the one of the demo page, which has plain digits. */
export function isSame(ours: Answer, theirs: Answer): boolean {
  const plain = (text: string | null) => (text === null ? null : plainDigits(text));
  return (
    ours.direction === theirs.direction &&
    ours.amount === theirs.amount &&
    plain(ours.merchant) === theirs.merchant &&
    plain(ours.account) === theirs.account
  );
}

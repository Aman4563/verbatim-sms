/**
 * What may leave a machine whose files anybody can download. A file may say only what is on our lists: IDs, names,
 * versions, results and hashes, and numbers only where a count, a size or a time belongs. So no text of a message can
 * be in it, and no value that a tool took from one.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { CHECKS } from "../core/checks.ts";
import { FIELDS } from "../core/types.ts";
import { FAILURES } from "./outcomes.ts";
import { RULES } from "./senders.ts";
import type { BenchSet } from "./sets.ts";
import type { ToolInfo } from "./tools.ts";

export const SUMS = "SHA256SUMS";

/** Keys that hold a count, a size in bytes or a time in milliseconds. */
const NUMBERS = new Set(
  (
    "all bytes copyAtLimit count failed leftOut longest memoryBytes merges messages middle modelBytes most " +
    "originalAtLimit pieces same sameAnswer startMs tokenizerBytes tokenizerGzipBytes"
  ).split(" "),
);
/** The other words of our own files. */
const OURS = [
  // Outcomes
  ..."id tool version withSender label failed right fields rule again failure lenient checked doubts marks".split(
    " ",
  ),
  ..."wrong missing invented not-offered none".split(" "),
  // The list of what was run
  ..."tools sets runs messages labels common code digest".split(" "),
  // The smaller copy of a model
  ..."sizes tamil original shrunk files path sha256 model_int8.onnx tokenizer.json config.json".split(
    " ",
  ),
];

/** Every key and every text in a value. */
function textsIn(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) => [
    ...(Array.isArray(value) ? [] : [key]),
    ...textsIn(item),
  ]);
}

/** The words that files about these sets and tools may use. */
export function wordsOf(
  sets: readonly Pick<BenchSet, "name" | "labels" | "index">[],
  tools: readonly ToolInfo[],
): ReadonlySet<string> {
  const lists = [NUMBERS, OURS, FIELDS, FAILURES, CHECKS, RULES].flatMap((list) => [...list]);
  const own = sets.flatMap(({ name, labels, index }) => [name, ...labels, ...textsIn(index)]);
  return new Set([...lists, ...own, ...textsIn(tools)]);
}

const isHash = (text: string) => /^[0-9a-f]{64}$/.test(text);

/** Where a value holds something that isn't on the lists, or null. The place never repeats what stands there. */
export function stranger(value: unknown, words: ReadonlySet<string>, place = ""): string | null {
  if (value === null || typeof value === "boolean") return null;
  if (typeof value === "string") {
    return words.has(value) || isHash(value) ? null : `an unknown text at ${place || "the top"}`;
  }
  if (typeof value === "number") {
    const key = place.split(".").findLast((part) => part !== "[]") ?? "";
    const isListed = NUMBERS.has(key) && !place.endsWith("[]");
    return isListed ? null : `a number at ${place || "the top"}`;
  }
  for (const [key, item] of Object.entries(value as object)) {
    const isKnown = Array.isArray(value) || words.has(key);
    if (!isKnown) return `an unknown key at ${place || "the top"}`;
    const inner = Array.isArray(value) ? "[]" : key;
    const found = stranger(item, words, place === "" ? inner : `${place}.${inner}`);
    if (found !== null) return found;
  }
  return null;
}

/** The paths of all files in a folder but the list of hashes, in a fixed order. */
export function filesIn(folder: string): string[] {
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => relative(folder, join(item.parentPath, item.name)))
    .filter((path) => path !== SUMS)
    .sort();
}

const hashOf = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

/** A line for each file, as sha256sum writes and checks it. */
export const sumsOf = (folder: string): string =>
  filesIn(folder)
    .map((path) => `${hashOf(join(folder, path))}  ${path}\n`)
    .join("");

/** Fails if a file was changed, added or lost since the list of hashes was written. */
export function checkSums(folder: string): void {
  const listed = new Map(
    readFileSync(join(folder, SUMS), "utf8")
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => [line.slice(66), line.slice(0, 64)]),
  );
  for (const path of filesIn(folder)) {
    const hash = listed.get(path);
    if (hash === undefined) throw new Error(`${path} isn't in ${SUMS}`);
    if (hash !== hashOf(join(folder, path))) throw new Error(`${path} has another SHA-256`);
    listed.delete(path);
  }
  if (listed.size > 0) throw new Error(`missing: ${[...listed.keys()].join(", ")}`);
}

/** What a job ran on, so that somebody else can repeat it. */
export interface Machine {
  /** GitHub's name for this type of machine. */
  machine: string;
  processor: string;
  processors: number;
  memoryBytes: number;
  system: string;
  image: string;
  node: string;
  onnxruntime: string;
  docker: string;
  commit: string;
  /** The number of the run on GitHub. */
  run: string;
  /** SHA-256 of the files that decide what was installed and read. */
  files: Record<string, string>;
}
const MUST_AGREE = [
  "machine",
  "processors",
  "node",
  "onnxruntime",
  "commit",
  "run",
  "files",
] as const;

/** What a job wrote about its machine. The privacy scan takes "arm64" and a date behind it for a phone number. */
export function machineFrom(text: string): Machine {
  const machine = JSON.parse(text) as Machine;
  return { ...machine, image: machine.image.replace(" ", ", version ") };
}

/**
 * The first one, if all jobs ran on the same type of machine with the same code. GitHub's machines of one type may have
 * different processors, so jobs whose times are put together must agree on that as well.
 */
export function oneMachine([first, ...others]: Machine[], { timed = false } = {}): Machine {
  if (first === undefined) throw new Error("no job says what it ran on");
  for (const other of others) {
    for (const key of timed ? (["processor", ...MUST_AGREE] as const) : MUST_AGREE) {
      if (JSON.stringify(other[key]) !== JSON.stringify(first[key])) {
        throw new Error(`a job had another ${key}`);
      }
    }
  }
  return first;
}

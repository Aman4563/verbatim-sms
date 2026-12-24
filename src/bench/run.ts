/**
 * Runs tools over sets of messages. Every message is saved as soon as a tool has read it in all its ways, so a
 * run can stop anywhere and go on later, and gives the same files as a run in one piece. A SetupError ends the run,
 * and the message that it hit isn't saved.
 */
import { createHash } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { readBothWays, type Tool } from "../core/tool.ts";
import type { Message, Reading } from "../core/types.ts";
import { type BenchOutcome, benchFile, benchOutcome, readBench } from "./outcomes.ts";
import { otherSender, type SenderRule } from "./senders.ts";
import { type BenchSet, CLOSED, OPEN_SETS } from "./sets.ts";
import type { Entry, ToolInfo } from "./tools.ts";

const REPOSITORY = join(import.meta.dirname, "..", "..");
/** What every answer goes through, whichever tool gave it. */
const COMMON_FILES = [
  "src/bench/outcomes.ts",
  "src/bench/run.ts",
  "src/bench/senders.ts",
  "src/core",
  "src/external",
  "src/tools/guard.ts",
  "src/tools/worker.ts",
];

function filesIn(path: string): string[] {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path)
    .sort()
    .flatMap((name) => filesIn(join(path, name)));
}

/** One hash over the code that decides what is saved for a tool. */
export function codeHash({ files }: Pick<Entry, "files">, root = REPOSITORY): string {
  const hash = createHash("sha256");
  for (const path of [...COMMON_FILES, ...files]) {
    for (const file of filesIn(join(root, path))) {
      hash
        .update(`${file.slice(root.length)}\0`)
        .update(readFileSync(file))
        .update("\0");
    }
  }
  return hash.digest("hex");
}

const sha256 = (data: string) => createHash("sha256").update(data).digest("hex");

/** The hash of the code shared by every tool, so outcomes made with different scoring code aren't mixed. */
export const commonHash = (root = REPOSITORY): string => codeHash({ files: [] }, root);

/** All outcomes of one message, in a fixed order. */
async function readMessage(
  tool: Tool,
  info: ToolInfo,
  message: Message,
  labels: BenchSet["labels"],
): Promise<BenchOutcome[]> {
  const { id, version, marks = {} } = info;
  const outcomes = (withSender: boolean, reading: Reading, rule?: SenderRule) =>
    labels.map((label) =>
      benchOutcome(message, {
        tool: id,
        version,
        withSender,
        reading,
        label,
        marks,
        ...(rule === undefined ? {} : { rule }),
      }),
    );
  const { withSender, withoutSender } = await readBothWays(tool, message);
  const other = otherSender(message.sender);
  const repeated =
    other === null
      ? []
      : outcomes(
          true,
          (await readBothWays(tool, { ...message, sender: other.sender })).withSender,
          other.rule,
        );
  return [...outcomes(true, withSender), ...repeated, ...outcomes(false, withoutSender)];
}

interface Header {
  set: string;
  tool: string;
  version: string;
  messages: string;
  code: string;
}

/** One line of a progress file: the outcomes of a message, or of its one more try after the time limit. */
interface Saved {
  id: string;
  again?: true;
  outcomes: BenchOutcome[];
}

export interface Places {
  /** Where a run saves as it goes. */
  progress: string;
}

const progressFile = ({ progress }: Places, set: string, tool: string) =>
  join(progress, set, `${tool}.jsonl`);

/** What was saved so far. Half a line at the end comes from a run that was stopped while writing, and is dropped. */
function readProgress(path: string, header: Header): Saved[] {
  if (!existsSync(path)) return [];
  const data = readFileSync(path);
  const whole = data.subarray(0, data.lastIndexOf("\n") + 1);
  if (whole.length < data.length) truncateSync(path, whole.length);
  if (whole.length === 0) return [];
  const [first = "", ...lines] = whole.toString("utf8").trimEnd().split("\n");
  if (first !== JSON.stringify(header)) {
    throw new Error(
      `${path} was saved with other messages, another version of the tool or other code: start again with --fresh`,
    );
  }
  const saved = lines.map((line) => JSON.parse(line) as Saved);
  const keys = saved.map(({ id, again }) => `${id} ${again === true}`);
  if (new Set(keys).size < keys.length) {
    throw new Error(`${path} holds a message twice: was another run going on?`);
  }
  return saved;
}

function open(entry: Entry, set: BenchSet, places: Places) {
  const { id, version } = entry.info;
  const path = progressFile(places, set.name, id);
  const code = codeHash(entry);
  const header: Header = { set: set.name, tool: id, version, messages: set.mark, code };
  const saved = readProgress(path, header);
  const save = (line: Saved) => {
    // Refuses anything that isn't an outcome.
    benchFile(line.outcomes);
    if (!existsSync(path) || statSync(path).size === 0) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, `${JSON.stringify(header)}\n`);
    }
    appendFileSync(path, `${JSON.stringify(line)}\n`);
    saved.push(line);
  };
  return { saved, save };
}

export function startAgain(set: string, tool: string, places: Places): void {
  rmSync(progressFile(places, set, tool), { force: true });
}

export interface Progress {
  done: number;
  total: number;
  /** Messages read by this call. */
  read: number;
}

/** Read what is left of a set with one tool, or at most `limit` messages of it. */
export async function runTool(
  entry: Entry,
  set: BenchSet,
  places: Places,
  limit = Number.POSITIVE_INFINITY,
): Promise<Progress> {
  const { saved, save } = open(entry, set, places);
  const done = new Set(saved.filter(({ again }) => !again).map(({ id }) => id));
  const left = set.messages.filter(({ id }) => !done.has(id)).slice(0, limit);
  if (left.length > 0) {
    // A tool may print what it reads, and other people's texts must not get into a log.
    const tool = entry.open({ silent: true });
    try {
      for (const message of left) {
        const outcomes = await readMessage(tool, entry.info, message, set.labels);
        save({ id: message.id, outcomes });
      }
    } finally {
      await tool.close();
    }
  }
  return { done: done.size + left.length, total: set.messages.length, read: left.length };
}

/** At most half of the processors were busy in the last minute. */
export const isQuiet = (load: number, processors: number): boolean => load <= processors / 2;

const isLate = ({ failure }: BenchOutcome) => failure === "late";

/** Messages with a reading that failed only by the time limit and hasn't had its one more try. */
function lateIn(saved: Saved[]): Saved[] {
  const again = new Set(saved.filter((line) => line.again).map(({ id }) => id));
  return saved.filter(({ id, outcomes }) => !again.has(id) && outcomes.some(isLate));
}

/**
 * One more try for each message with a late reading. Both tries are kept, and only a reading that was late gets a
 * second outcome. Whatever comes out this time counts.
 */
export async function runLateAgain(
  entry: Entry,
  set: BenchSet,
  places: Places,
  quiet: () => boolean = () => true,
): Promise<{ again: number; stillLate: number; stopped: boolean }> {
  const { saved, save } = open(entry, set, places);
  const late = lateIn(saved);
  let stillLate = 0;
  let done = 0;
  let stopped = false;
  if (late.length > 0) {
    const messages = new Map(set.messages.map((message) => [message.id, message]));
    const tool = entry.open({ silent: true });
    try {
      for (const { id, outcomes } of late) {
        // The one more try means nothing on a busy computer, so stop the moment it stops being quiet.
        if (!quiet()) {
          stopped = true;
          break;
        }
        const message = messages.get(id);
        if (message === undefined) {
          throw new Error("a late message is no longer in the set: run it again");
        }
        const second = await readMessage(tool, entry.info, message, set.labels);
        const replaced = second
          .filter((_, i) => isLate(outcomes[i] as BenchOutcome))
          .map((outcome) => ({ ...outcome, again: true as const }));
        if (replaced.some(isLate)) stillLate += 1;
        save({ id, again: true, outcomes: replaced });
        done += 1;
      }
    } finally {
      await tool.close();
    }
  }
  return { again: done, stillLate, stopped };
}

/** Beside the outcomes: every tool that should have run, and which messages each set and each run had. */
export interface Manifest {
  tools: ToolInfo[];
  sets: Record<
    string,
    {
      messages: string;
      count: number;
      leftOut: number;
      labels: BenchSet["labels"];
      /** The tools that should have read it. */
      tools: string[];
    }
  >;
  /** By set and tool: what the tool read, and the code and bytes it was read with. */
  runs: Record<string, Record<string, Run>>;
  /** The hash of the opening the closed test was read under, so it can't be reread differently. */
  sealedOpening?: string;
}

export interface Run {
  /** The mark of the messages and labels the tool read. */
  messages: string;
  /** The shared scoring code. The report refuses results that don't all share it. */
  common: string;
  /** All the code that decided this tool's outcomes. */
  code: string;
  /** SHA-256 of the written outcome file, so an edited file is caught. */
  digest: string;
}

export const MANIFEST = "manifest.json";
export const indexFile = (set: string) => join("messages", `${set}.jsonl`);
export const outcomeFile = (set: string, tool: string) => join("outcomes", set, `${tool}.jsonl`);

function write(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

const inOrder = <T>(of: Record<string, T>, order: readonly string[]): Record<string, T> =>
  Object.fromEntries(order.flatMap((key) => (of[key] === undefined ? [] : [[key, of[key]]])));

/**
 * Write what was saved so far as results, in the order of the messages, so that nothing shows in how many pieces the
 * run was made. Every tool is listed, also those that haven't run, so that the report can say that they are missing.
 */
export function writeResults(
  out: string,
  set: BenchSet,
  { ran, expected, all }: Record<"ran" | "expected" | "all", readonly Entry[]>,
  places: Places,
): void {
  const path = join(out, MANIFEST);
  const before = (
    existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : { sets: {}, runs: {} }
  ) as Manifest;
  // The closed test records the opening it was read under. A different opening on the same results is refused.
  if (
    set.opening !== undefined &&
    before.sealedOpening !== undefined &&
    before.sealedOpening !== set.opening
  ) {
    throw new Error(
      "the closed test was already run under another opening: start a fresh results folder",
    );
  }
  const ids = all.map(({ info }) => info.id);
  const place = new Map(set.messages.map(({ id }, i) => [id, i]));
  const common = commonHash();
  const runs = { ...before.runs[set.name] };
  for (const entry of ran) {
    const { id } = entry.info;
    const outcomePath = join(out, outcomeFile(set.name, id));
    const { saved } = open(entry, set, places);
    if (saved.length === 0) {
      // Nothing is saved, so no stale file or run may be left behind (as --fresh clears progress).
      rmSync(outcomePath, { force: true });
      delete runs[id];
      continue;
    }
    const outcomes = saved
      .toSorted(
        (a, b) =>
          (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0) ||
          Number(a.again ?? false) - Number(b.again ?? false),
      )
      .flatMap((line) => line.outcomes);
    const text = benchFile(outcomes);
    write(outcomePath, text);
    runs[id] = { messages: set.mark, common, code: codeHash(entry), digest: sha256(text) };
  }
  write(
    join(out, indexFile(set.name)),
    set.index.map((item) => `${JSON.stringify(item)}\n`).join(""),
  );
  const sets = {
    ...before.sets,
    [set.name]: {
      messages: set.mark,
      count: set.messages.length,
      leftOut: set.leftOut.length,
      labels: set.labels,
      tools: ids.filter((id) => expected.some(({ info }) => info.id === id)),
    },
  };
  const names = [...OPEN_SETS, CLOSED];
  const sealedOpening = set.opening ?? before.sealedOpening;
  const manifest: Manifest = {
    tools: all.map(({ info }) => info),
    sets: inOrder(sets, names),
    runs: inOrder({ ...before.runs, [set.name]: inOrder(runs, ids) }, names),
    ...(sealedOpening === undefined ? {} : { sealedOpening }),
  };
  write(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

export const readOutcomes = (out: string, set: string, tool: string): BenchOutcome[] =>
  readBench(readFileSync(join(out, outcomeFile(set, tool)), "utf8"));

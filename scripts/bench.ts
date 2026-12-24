/**
 * Run the tools over the messages and write what came out to results/: IDs and outcomes, never a text.
 * It prints how many messages were read and no score.
 *
 * Usage: node scripts/bench.ts [--set NAME]... [--tool ID]... [--limit N] [--fresh] [--late]
 *                              [--out FOLDER] [--progress FOLDER]
 *        node scripts/bench.ts --open-closed-test [--limit N] [--late] ...
 *   --set, --tool       only these. Otherwise all open sets and all tools
 *   --limit             stop after this many messages. The same command goes on from there
 *   --fresh             forget what was saved for these sets and tools
 *   --late              one more try for each message that failed only by the time limit. Refused on a busy computer
 *   --open-closed-test  the closed test and nothing else. It also needs a committed data/opening.json
 */
import { availableParallelism, loadavg } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { isQuiet, runLateAgain, runTool, startAgain, writeResults } from "../src/bench/run.ts";
import {
  type BenchSet,
  CLOSED,
  loadClosedSet,
  loadOpen,
  OPEN_SETS,
  type OpenSet,
} from "../src/bench/sets.ts";
import { ENTRIES, type Entry } from "../src/bench/tools.ts";

const ROOT = join(import.meta.dirname, "..");

interface Options {
  root?: string;
  entries?: readonly Entry[];
  /** For tests with a made-up closed set. */
  alikeSha256?: string;
  load?: number;
  say?: (line: string) => void;
}

function chosen<T extends string>(
  asked: string[] | undefined,
  known: readonly T[],
  what: string,
): T[] {
  for (const name of asked ?? []) {
    if (!known.includes(name as T)) {
      throw new Error(`unknown ${what} "${name}". There are: ${known.join(", ")}`);
    }
  }
  return known.filter((name) => asked === undefined || asked.includes(name));
}

/** The closed set and the tools that its opening names, in exactly the versions that it names. */
function closedRun(options: Options, entries: readonly Entry[]) {
  const { root = ROOT, alikeSha256 } = options;
  const { tools, ...set } = loadClosedSet({ root, ...(alikeSha256 ? { alikeSha256 } : {}) });
  const picked = Object.entries(tools).map(([id, version]) => {
    const entry = entries.find(({ info }) => info.id === id && info.version === version);
    if (entry === undefined)
      throw new Error(`the opening names ${id} ${version}, which isn't here`);
    // Silence the worker, so a tool that prints the message can't leak a sealed text to the console.
    return { ...entry, open: () => entry.open({ silent: true }) };
  });
  return { sets: [() => set as BenchSet], picked };
}

export async function bench(args: string[], options: Options = {}): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      set: { type: "string", multiple: true },
      tool: { type: "string", multiple: true },
      limit: { type: "string" },
      fresh: { type: "boolean", default: false },
      late: { type: "boolean", default: false },
      out: { type: "string" },
      progress: { type: "string" },
      "open-closed-test": { type: "boolean", default: false },
    },
  });
  const { root = ROOT, entries = ENTRIES, say = console.log } = options;
  const out = resolve(root, values.out ?? "results");
  const places = { progress: resolve(root, values.progress ?? join(".cache", "bench")) };
  const sealedDir = resolve(root, ".sealed");
  for (const folder of [out, places.progress]) {
    if (folder === sealedDir || folder.startsWith(`${sealedDir}/`)) {
      throw new Error("results and progress may not be written under .sealed");
    }
  }
  let left = values.limit === undefined ? Number.POSITIVE_INFINITY : Number(values.limit);
  if (!(left > 0) || (values.limit !== undefined && !Number.isInteger(left))) {
    throw new Error("--limit must be a whole number above 0");
  }

  // Before anything is read, so that asking in the wrong way never touches the closed test.
  const closed = values["open-closed-test"];
  if (values.set?.includes(CLOSED)) {
    throw new Error(
      "the closed test is refused: only --open-closed-test opens it, for its one run",
    );
  }
  if (closed && (values.set || values.tool || values.fresh)) {
    throw new Error("--open-closed-test takes no --set, --tool or --fresh: its opening decides");
  }
  if (values.late && values.fresh) {
    throw new Error("--late takes no --fresh: it would let a message be read again without end");
  }
  const { sets, picked } = closed
    ? closedRun(options, entries)
    : {
        sets: chosen<OpenSet>(values.set, OPEN_SETS, "set").map(
          (name) => () => loadOpen(name, { root }),
        ),
        picked: entries.filter(({ info }) =>
          chosen(
            values.tool,
            entries.map((entry) => entry.info.id),
            "tool",
          ).includes(info.id),
        ),
      };

  const quiet = () => isQuiet(options.load ?? loadavg()[0] ?? 0, availableParallelism());
  if (values.late && !quiet()) {
    throw new Error("the computer is busy, so the time limit would mean little: try again later");
  }

  for (const loadIt of sets) {
    const set = loadIt();
    for (const entry of picked) {
      const { id } = entry.info;
      if (values.late) {
        const { again, stillLate, stopped } = await runLateAgain(entry, set, places, quiet);
        if (again > 0) say(`${set.name}, ${id}: ${again} read once more, ${stillLate} late again`);
        if (stopped) {
          say(
            `${set.name}, ${id}: stopped because the computer got busy; run --late again when quiet`,
          );
        }
      } else {
        if (values.fresh) startAgain(set.name, id, places);
        if (left === 0) continue;
        const { done, total, read } = await runTool(entry, set, places, left);
        left -= read;
        say(`${set.name}, ${id}: ${done} of ${total} messages read, ${read} of them now`);
      }
    }
    // The opening says which tools read the closed test. Every tool should read the others.
    const expected = closed ? picked : entries;
    writeResults(out, set, { ran: picked, expected, all: entries }, places);
  }
}

if (import.meta.main) {
  try {
    await bench(process.argv.slice(2));
  } catch (error) {
    // Our own errors name IDs and files only.
    console.error(`bench: ${error instanceof Error ? error.message : String(error)}`);
    const places =
      error instanceof Error ? error.stack?.match(/(?:src|scripts)\/\S+\.ts:\d+/g) : null;
    if (places) console.error(`  at ${places.join(" ")}`);
    process.exitCode = 1;
  }
}

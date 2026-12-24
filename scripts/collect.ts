/**
 * Take in what the jobs of a run gave, once `gh run download` has fetched it. Files whose hashes don't fit are refused,
 * and nothing is written before every part is there. Then this writes results/, data/shrunk-model.json, which says
 * whether our smaller copy is accepted, and data/speed.json.
 *
 * Usage: node scripts/collect.ts FOLDER
 *   FOLDER has a folder for each job: bench, speed-1, speed-2 and speed-3
 */
import { cpSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { copyFile, type Measured, type SpeedFile } from "../src/bench/extras.ts";
import { checkSums, machineFrom, oneMachine } from "../src/bench/packed.ts";
import { countAll, loadResults } from "../src/bench/report.ts";
import { loadOpen, OPEN_SETS, type OpenSet } from "../src/bench/sets.ts";
import { MACHINES, type Speed, speedResult } from "../src/bench/speed.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { writeJson } from "./write-json.ts";

const ROOT = join(import.meta.dirname, "..");

/** What must be there, where it goes, and who hears about it. The tests ask for less. */
interface Options {
  sets?: readonly OpenSet[];
  tools?: readonly string[];
  root?: string;
  say?: (line: string) => void;
}

export function collect(
  folder: string,
  {
    sets = OPEN_SETS,
    tools = ENTRIES.map(({ info }) => info.id),
    root = ROOT,
    say = console.log,
  }: Options = {},
): void {
  const timed = Array.from({ length: MACHINES }, (_, i) => `speed-${i + 1}`);
  const jobs = ["bench", ...timed];
  for (const job of jobs) checkSums(join(folder, job));
  const read = (...path: string[]) => readFileSync(join(folder, ...path), "utf8");
  const machineOf = (job: string) => machineFrom(read(job, "machine.json"));
  const machine = oneMachine(jobs.map(machineOf));
  const { files: _, ...timing } = oneMachine(timed.map(machineOf), { timed: true });

  // Every tool must have read every message, also the ones that were late a second time.
  const from = join(folder, "bench", "results");
  const results = loadResults(from);
  for (const name of sets) {
    const own = results.sets[name];
    if (own === undefined) throw new Error(`${name} wasn't read`);
    const { index, labels } = loadOpen(name);
    if (!isDeepStrictEqual(own.index, index)) throw new Error(`${name}: these are other messages`);
    for (const tool of tools) {
      for (const label of labels) {
        for (const withSender of [true, false]) {
          const all = countAll(index, own.outcomes[tool] ?? [], { label, withSender });
          if (all.some(({ counted }) => counted === null || counted.waiting))
            throw new Error(`${name}, ${tool}: a message is missing or waits for its one more try`);
        }
      }
    }
  }
  const measured: Measured = JSON.parse(read("bench", "pieces.json"));
  const copy = copyFile(results, measured, machine);
  const speeds = speedResult(timed.map((job): Speed[] => JSON.parse(read(job, "speed.json"))));
  const speed: SpeedFile = { machine: timing, ...speeds };

  rmSync(join(root, "results"), { recursive: true, force: true });
  cpSync(from, join(root, "results"), { recursive: true });
  say("results/ written");
  for (const [path, value] of Object.entries({
    "results/machine.json": machine,
    // With the outcomes, all that the report needs to work out data/shrunk-model.json again.
    "results/pieces.json": measured,
    "data/shrunk-model.json": copy,
    "data/speed.json": speed,
  })) {
    writeJson(join(root, path), value);
    say(`${path} written`);
  }
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error("which folder?");
  collect(folder);
}

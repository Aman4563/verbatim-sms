/**
 * Take in what the jobs of a run gave, once `gh run download` has fetched it. Files whose hashes don't fit are refused,
 * and nothing is written before every part is there. Then this writes results/, data/shrunk-model.json, which says
 * whether our smaller copy is accepted, and data/speed.json.
 *
 * Usage: node scripts/collect.ts FOLDER
 *   FOLDER has a folder for each job: bench, speed-1, speed-2 and speed-3
 */
import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkSums, type Machine, oneMachine } from "../src/bench/packed.ts";
import { countAll } from "../src/bench/report.ts";
import { readOutcomes } from "../src/bench/run.ts";
import { loadOpen, OPEN_SETS } from "../src/bench/sets.ts";
import { type BothRead, type Pieces, RUNTIME, shrunkResult } from "../src/bench/shrunk.ts";
import { MACHINES, type Speed, speedResult } from "../src/bench/speed.ts";
import { ENTRIES } from "../src/bench/tools.ts";
import { LOCKED } from "../src/tools/models.ts";

const ROOT = join(import.meta.dirname, "..");
const [folder] = process.argv.slice(2);
if (folder === undefined) throw new Error("which folder?");
const json = (...path: string[]) => JSON.parse(readFileSync(join(folder, ...path), "utf8"));
const write = (name: string, value: unknown) => {
  writeFileSync(join(ROOT, "data", name), `${JSON.stringify(value, null, 2)}\n`);
  console.log(`data/${name} written`);
};

const timed = Array.from({ length: MACHINES }, (_, i) => `speed-${i + 1}`);
for (const job of ["bench", ...timed]) checkSums(join(folder, job));
const machineOf = (job: string) => json(job, "machine.json") as Machine;
const { files: _, ...reading } = oneMachine(["bench", ...timed].map(machineOf));
const { files: __, ...timing } = oneMachine(timed.map(machineOf), { timed: true });

// Every tool must have read every message, also the ones that were late a second time.
const results = join(folder, "bench", "results");
const read: Record<string, BothRead> = {};
for (const name of OPEN_SETS) {
  const { index, labels } = loadOpen(name);
  const outcomes = (tool: string) => readOutcomes(results, name, tool);
  for (const { info } of ENTRIES) {
    for (const label of labels) {
      for (const withSender of [true, false]) {
        const counted = countAll(index, outcomes(info.id), { label, withSender });
        if (counted.some((one) => one.counted === null || one.counted.waiting)) {
          throw new Error(
            `${name}, ${info.id}: a message is missing or waits for its one more try`,
          );
        }
      }
    }
  }
  read[name] = { index, original: outcomes("altslate"), copy: outcomes("altslate-shrunk") };
}
const speeds = speedResult(timed.map((job) => json(job, "speed.json") as Speed[]));
const { sizes, sets } = json("bench", "pieces.json") as {
  sizes: { modelBytes: number; tokenizerGzipBytes: number };
  sets: Record<string, Pieces>;
};
const [original, copy] = ["altslate", "altslate-shrunk"].map((id) =>
  LOCKED.find((model) => model.id === id),
);
const model = copy?.files.find(({ path }) => path === "model_int8.onnx");
if (model?.bytes !== sizes.modelBytes)
  throw new Error("the copy has another size than the pinned one");
const shrunk = shrunkResult(read, sets, { ...sizes, runtimeGzipBytes: RUNTIME.gzipBytes });

rmSync(join(ROOT, "results"), { recursive: true, force: true });
cpSync(results, join(ROOT, "results"), { recursive: true });
cpSync(join(folder, "bench", "machine.json"), join(ROOT, "results", "machine.json"));
console.log("results/ written");
write("shrunk-model.json", {
  model: { sha256: model.sha256, madeFrom: original?.revision, madeWith: copy?.madeWith },
  runtime: RUNTIME,
  machine: reading,
  ...shrunk,
});
write("speed.json", { machine: timing, ...speeds });

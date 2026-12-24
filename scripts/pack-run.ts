/**
 * Get the files of a job ready to leave its machine. Anybody can download them, so this fails if one says anything but
 * IDs, names, results and numbers (src/bench/packed.ts). It adds what the machine was, and the SHA-256 of every file.
 *
 * Usage: node scripts/pack-run.ts FOLDER
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism, totalmem } from "node:os";
import { join } from "node:path";
import { filesIn, type Machine, SUMS, stranger, sumsOf, wordsOf } from "../src/bench/packed.ts";
import { loadOpen, OPEN_SETS, type OpenSet } from "../src/bench/sets.ts";
import { ENTRIES } from "../src/bench/tools.ts";

const ROOT = join(import.meta.dirname, "..");
const MOST_BYTES = 20e6;
const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const output = (command: string, ...args: string[]) =>
  execFileSync(command, args, { encoding: "utf8" }).trim();

function thisMachine(): Machine {
  const { env } = process;
  const [, processor = "unknown"] = /^Model name:\s*(.+)$/m.exec(output("lscpu")) ?? [];
  const [, system = "unknown"] =
    /^PRETTY_NAME="(.+)"$/m.exec(readFileSync("/etc/os-release", "utf8")) ?? [];
  const installed = join(ROOT, "node_modules", "onnxruntime-node", "package.json");
  return {
    machine: env.MACHINE ?? "unknown",
    processor,
    processors: availableParallelism(),
    memoryBytes: totalmem(),
    system,
    image: `${env.ImageOS} ${env.ImageVersion}`,
    node: process.version,
    onnxruntime: JSON.parse(readFileSync(installed, "utf8")).version,
    docker: output("docker", "version", "--format", "{{.Server.Version}}"),
    commit: env.GITHUB_SHA ?? "unknown",
    run: env.GITHUB_RUN_ID ?? "unknown",
    files: Object.fromEntries(
      [
        "adapters/jvm/Dockerfile",
        "data/dev.jsonl",
        "data/models.lock.json",
        "data/sources.lock.json",
        "package-lock.json",
        "tools/requirements.txt",
      ].map((path) => [path, sha256(readFileSync(join(ROOT, path)))]),
    ),
  };
}

/** `sets` are those whose IDs may stand in the files. */
export function pack(
  folder: string,
  {
    sets = OPEN_SETS,
    machine = thisMachine,
    say = console.log,
  }: { sets?: readonly OpenSet[]; machine?: () => Machine; say?: (line: string) => void } = {},
): void {
  const words = wordsOf(
    sets.map((name) => loadOpen(name)),
    ENTRIES.map(({ info }) => info),
  );
  for (const path of filesIn(folder)) {
    const text = readFileSync(join(folder, path), "utf8");
    const values = path.endsWith(".jsonl")
      ? text.split("\n").filter((line) => line !== "")
      : [text];
    for (const [i, value] of values.entries()) {
      const found = stranger(JSON.parse(value), words);
      if (found !== null) throw new Error(`${path}, line ${i + 1}: ${found}`);
    }
  }
  writeFileSync(join(folder, "machine.json"), `${JSON.stringify(machine(), null, 2)}\n`);
  const files = filesIn(folder);
  const bytes = files.reduce((all, path) => all + statSync(join(folder, path)).size, 0);
  if (bytes > MOST_BYTES) throw new Error("that is more than 20 MB");
  const sums = sumsOf(folder);
  writeFileSync(join(folder, SUMS), sums);
  say(`pack: ${files.length} files, ${bytes} bytes, and no text of a message in them`);
  // In the log, so that files that were changed later can be told from these.
  say(`pack: ${SUMS} has the SHA-256 ${sha256(sums)}`);
}

if (import.meta.main) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) throw new Error("which folder?");
  pack(folder);
}

/**
 * Work out the report from the outcomes in results/, without any tool, model or text.
 *
 * It also works out data/shrunk-model.json again, which says whether our smaller copy of a model is accepted. As long as
 * there are no outcomes, that file must at least follow from its own figures.
 *
 * A tool's code may change after the run. The report then says so beside its figures, and --check fails until it does.
 *
 * The README holds the answer and a short table between marks, and they are written there too.
 *
 * Usage: node scripts/report.ts [--check] [--from FOLDER]
 *   --check  only compare results/summary.json, results/report.md and the README with what would be written
 *   --from   another folder than results/
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import {
  type CopyFile,
  copyAddsUp,
  copyFile,
  type Extras,
  type Measured,
  type MeasuredCode,
  type SpeedFile,
} from "../src/bench/extras.ts";
import type { Machine } from "../src/bench/packed.ts";
import { frontPage, reportPage } from "../src/bench/page.ts";
import { hasResults, loadResults, type Results, summarise } from "../src/bench/report.ts";
import { codeHash, type Manifest } from "../src/bench/run.ts";
import { ENTRIES, type Entry } from "../src/bench/tools.ts";
import { withBlocks } from "./doc-counts.ts";

const ROOT = join(import.meta.dirname, "..");
const COPY = "data/shrunk-model.json";

/** What scripts/collect.ts wrote beside the outcomes. */
function besideOf(root: string) {
  const read = (path: string) =>
    existsSync(join(root, path)) ? JSON.parse(readFileSync(join(root, path), "utf8")) : undefined;
  return {
    machine: read("results/machine.json") as Machine | undefined,
    measured: read("results/pieces.json") as Measured | undefined,
    speed: read("data/speed.json") as SpeedFile | undefined,
    copy: read(COPY) as CopyFile | undefined,
  };
}

/** Whether the file about our copy is what the outcomes give, or what its own figures give if there are none. */
function isCopyRight(root: string, results?: Results): boolean {
  const { copy, measured, machine } = besideOf(root);
  if (copy === undefined) return true;
  if (results === undefined) return copyAddsUp(copy);
  if (measured === undefined || machine === undefined) return false;
  return isDeepStrictEqual(copy, copyFile(results, measured, machine));
}

/** The code that each tool was measured with, compared with the code that is running now. */
function measuredCode({ tools, runs }: Manifest, entries: readonly Entry[]) {
  const here = new Map(entries.map((entry) => [entry.info.id, codeHash(entry)]));
  const code: Record<string, MeasuredCode> = {};
  for (const { id } of tools) {
    // It is the same on every set, or loadResults refuses the results.
    const version = Object.values(runs).find((run) => run[id])?.[id]?.code;
    if (version !== undefined) code[id] = { version, hasChanged: version !== here.get(id) };
  }
  return code;
}

/** What went wrong, or null. */
export function report(
  args: string[],
  say: (line: string) => void = console.log,
  root = ROOT,
  entries: readonly Entry[] = ENTRIES,
): string | null {
  const { values } = parseArgs({
    args,
    options: { check: { type: "boolean", default: false }, from: { type: "string" } },
  });
  const folder = resolve(root, values.from ?? "results");
  // The files beside the outcomes belong to those of this repository, not to those of another folder.
  const isOurs = values.from === undefined;
  const names = ["summary.json", "report.md"];
  if (!hasResults(folder)) {
    if (names.some((name) => existsSync(join(folder, name)))) {
      return "there is a report without the results that it came from";
    }
    if (isOurs && !isCopyRight(root)) return `the figures in ${COPY} don't fit together`;
    if (!values.check) return "there are no results: run npm run bench";
    say("report: no results yet, so there is nothing to check");
    return null;
  }
  const results = loadResults(folder);
  if (isOurs && !isCopyRight(root, results)) return `not what the outcomes give: ${COPY}`;
  const { machine, speed, copy } = besideOf(root);
  const beside: Extras = {
    ...(machine && { machine }),
    ...(speed && { speed }),
    ...(copy && { copy }),
  };
  const code = measuredCode(results.manifest, entries);
  const summary = summarise(results);
  const texts = [
    `${JSON.stringify(summary, null, 2)}\n`,
    reportPage(summary, results.statuses, { ...(isOurs ? beside : {}), code }),
  ];
  const wanted = new Map(names.map((name, i) => [join(folder, name), texts[i] ?? ""]));
  const path = join(root, "README.md");
  if (isOurs && existsSync(path)) {
    const front = frontPage(summary, results.statuses);
    wanted.set(path, withBlocks(readFileSync(path, "utf8"), front, "results"));
  }
  const stale = [...wanted]
    .filter(([path, text]) => !existsSync(path) || readFileSync(path, "utf8") !== text)
    .map(([path]) => basename(path));
  if (values.check) {
    if (stale.length > 0) {
      const all = Object.values(code);
      const changed = all.filter(({ hasChanged }) => hasChanged).length;
      const why =
        changed === 0
          ? ""
          : ` The code has changed since the run for ${changed} of ${all.length} tools, and the page has to say so.`;
      return `not what the outcomes give: ${stale.join(", ")}.${why} npm run report repairs that, without a new run`;
    }
    say("report: every file is what the outcomes give");
    return null;
  }
  for (const [path, text] of wanted) writeFileSync(path, text);
  say(`report: ${stale.length === 0 ? "nothing changed" : `wrote ${stale.join(" and ")}`}`);
  return null;
}

if (import.meta.main) {
  try {
    const problem = report(process.argv.slice(2));
    if (problem !== null) throw new Error(problem);
  } catch (error) {
    console.error(`report: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

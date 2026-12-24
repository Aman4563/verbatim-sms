/**
 * Work out the report from the outcomes in results/, without any tool, model or text.
 *
 * It also works out data/shrunk-model.json again, which says whether our smaller copy of a model is accepted. As long as
 * there are no outcomes, that file must at least follow from its own figures.
 *
 * Usage: node scripts/report.ts [--check] [--from FOLDER]
 *   --check  only compare results/summary.json and results/report.md with what would be written
 *   --from   another folder than results/
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual, parseArgs } from "node:util";
import {
  type CopyFile,
  copyAddsUp,
  copyFile,
  type Extras,
  type Measured,
  type SpeedFile,
} from "../src/bench/extras.ts";
import type { Machine } from "../src/bench/packed.ts";
import { reportPage } from "../src/bench/page.ts";
import { hasResults, loadResults, type Results, summarise } from "../src/bench/report.ts";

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

/** What went wrong, or null. */
export function report(
  args: string[],
  say: (line: string) => void = console.log,
  root = ROOT,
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
  const summary = summarise(results);
  const texts = [
    `${JSON.stringify(summary, null, 2)}\n`,
    reportPage(summary, results.statuses, isOurs ? beside : {}),
  ];
  const stale = names.filter((name, i) => {
    const path = join(folder, name);
    return !existsSync(path) || readFileSync(path, "utf8") !== texts[i];
  });
  if (values.check) {
    if (stale.length > 0) return `not what the outcomes give: ${stale.join(", ")}`;
    say("report: both files are what the outcomes give");
    return null;
  }
  for (const [i, name] of names.entries()) writeFileSync(join(folder, name), texts[i] ?? "");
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

/**
 * Work out the report from the outcomes in results/, without any tool, model or text.
 *
 * Usage: node scripts/report.ts [--check] [--from FOLDER]
 *   --check  only compare results/summary.json and results/report.md with what would be written
 *   --from   another folder than results/
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import type { Extras } from "../src/bench/extras.ts";
import { reportPage } from "../src/bench/page.ts";
import { hasResults, loadResults, summarise } from "../src/bench/report.ts";

const ROOT = join(import.meta.dirname, "..");

/** The machine, the speed and our smaller copy: what scripts/collect.ts wrote beside the outcomes. */
function extras(): Extras {
  const read = (path: string) =>
    existsSync(join(ROOT, path)) ? JSON.parse(readFileSync(join(ROOT, path), "utf8")) : undefined;
  const machine = read("results/machine.json");
  const speed = read("data/speed.json");
  const copy = read("data/shrunk-model.json");
  return { ...(machine && { machine }), ...(speed && { speed }), ...(copy && { copy }) };
}

/** What went wrong, or null. */
export function report(args: string[], say: (line: string) => void = console.log): string | null {
  const { values } = parseArgs({
    args,
    options: { check: { type: "boolean", default: false }, from: { type: "string" } },
  });
  const folder = resolve(ROOT, values.from ?? "results");
  const names = ["summary.json", "report.md"];
  if (!hasResults(folder)) {
    if (names.some((name) => existsSync(join(folder, name)))) {
      return "there is a report without the results that it came from";
    }
    if (!values.check) return "there are no results: run npm run bench";
    say("report: no results yet, so there is nothing to check");
    return null;
  }
  const results = loadResults(folder);
  const summary = summarise(results);
  // They belong to the results of this repository, not to those of another folder.
  const beside = values.from === undefined ? extras() : {};
  const texts = [
    `${JSON.stringify(summary, null, 2)}\n`,
    reportPage(summary, results.statuses, beside),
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

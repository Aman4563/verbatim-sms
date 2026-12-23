/**
 * Fail if git would publish anything of the sealed test: a file of its folder, or one of its texts, IDs or
 * label hashes in any other file. Without a sealed test on this computer, only the files are looked for.
 *
 * Usage: node scripts/sealed-scan.ts [--staged]
 *   --staged  look at what the next commit holds, not at the files as they are now
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { leakFinder } from "../src/check/leaks.ts";
import { loadSplit } from "../src/check/splits.ts";
import { publicFiles, report, stagedFiles } from "./files.ts";

const files = process.argv.includes("--staged") ? stagedFiles() : publicFiles();
const isInside = (path: string) => path.split("/").includes(".sealed");
const problems = files
  .filter(({ path }) => isInside(path))
  .map(({ path }) => `${path}: belongs to the sealed test`);

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trimEnd();
// A second worktree has no copy of the folder. It is in the first one then.
const roots = [
  git("rev-parse", "--show-toplevel"),
  dirname(git("rev-parse", "--path-format=absolute", "--git-common-dir")),
];
const root = roots.find((folder) => existsSync(join(folder, ".sealed", "families.ts")));
if (problems.length === 0 && root !== undefined) {
  const find = leakFinder(loadSplit("sealed", { root }).source, loadSplit("dev").source);
  for (const { path, text } of files) {
    for (const what of find(path, text)) problems.push(`${path}: holds ${what} of the sealed test`);
  }
}
report("sealed-scan", files.length, problems);

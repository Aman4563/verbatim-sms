/**
 * Fail if git would publish anything of the sealed test: a file of its folder, or one of its texts in any
 * other file. Without a sealed test on this computer, only the files are looked for.
 *
 * Usage: node scripts/sealed-scan.ts
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { screens } from "../src/check/queue.ts";
import { loadSplit } from "../src/check/splits.ts";
import { publicFiles, report } from "./files.ts";

/** One spacing, and line ends as JSON and code write them. */
const plain = (text: string) =>
  text.replace(/\\"/g, '"').replace(/\\n/g, " ").replace(/\s+/g, " ").toLowerCase();

const files = publicFiles();
const inFolder = files.filter(({ path }) => path.split("/").includes(".sealed"));
const problems = inFolder.map(({ path }) => `${path}: belongs to the sealed test`);

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trimEnd();
if (problems.length === 0 && existsSync(join(root, ".sealed", "families.ts"))) {
  const texts = screens(loadSplit("sealed", { root }).source).map(({ text }) => plain(text));
  for (const { path, text } of files) {
    const own = plain(text);
    if (texts.some((sealed) => own.includes(sealed))) {
      problems.push(`${path}: holds a text of the sealed test`);
    }
  }
}
report("sealed-scan", files.length, problems);

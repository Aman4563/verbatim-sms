import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** Tracked files, plus new ones that aren't ignored, so a mistake shows before the commit. */
export function publicFiles(): { path: string; text: string }[] {
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
  );
  const files = listed
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(ROOT, path)))
    .map((path) => ({ path, text: readFileSync(join(ROOT, path), "utf8") }));
  if (files.length === 0) throw new Error("found no files to check");
  return files;
}

export function lineOf(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

/** Print the problems and set the exit code: 0 for none, 1 for some. */
export function report(name: string, files: number, problems: string[]): void {
  for (const problem of problems) console.log(problem);
  console.error(`${name}: ${files} files, ${problems.length} problems`);
  if (problems.length > 0) process.exitCode = 1;
}

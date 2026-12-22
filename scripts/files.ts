import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Some editors save in UTF-16, where a search for a text would find nothing. */
function decode(data: Buffer): string {
  const isWide = data[0] === 0xff && data[1] === 0xfe;
  return isWide ? data.toString("utf16le") : data.toString("utf8");
}

/** Tracked files, plus new ones that aren't ignored, so a mistake shows before the commit. */
export function publicFiles(): { path: string; text: string }[] {
  // The repository that the command runs in.
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
    encoding: "utf8",
  }).trimEnd();
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60_000 },
  );
  const files = listed
    .split("\0")
    .filter((path) => path !== "" && existsSync(join(root, path)))
    .map((path) => ({ path, text: decode(readFileSync(join(root, path))) }));
  if (files.length === 0) throw new Error("found no files to check");
  return files;
}

/** The files that the next commit changes, as they will be in it. Only removed files means none. */
export function stagedFiles(): { path: string; text: string }[] {
  const git = (...args: string[]) =>
    execFileSync("git", args, { maxBuffer: 64 * 1024 * 1024, timeout: 60_000 });
  const root = git("rev-parse", "--show-toplevel").toString("utf8").trimEnd();
  return git("-C", root, "diff", "--cached", "--name-only", "--diff-filter=d", "--no-renames", "-z")
    .toString("utf8")
    .split("\0")
    .filter((path) => path !== "")
    .map((path) => ({ path, text: decode(git("-C", root, "show", `:${path}`)) }));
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

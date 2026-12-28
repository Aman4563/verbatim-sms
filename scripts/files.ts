import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PNG = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
/**
 * All of a PNG but its pixels. They are compressed, so as text they are noise, in which a scan finds payment IDs. Notes
 * that a program left in the file stay. What the picture shows is for a person to check.
 */
function withoutPixels(data: Buffer): Buffer {
  if (!data.subarray(0, PNG.length).equals(PNG)) return data;
  const kept: Buffer[] = [];
  // Each part has 4 bytes for the length of its content, 4 for its name, the content, and 4 for a checksum.
  for (let at = PNG.length; at < data.length; ) {
    const end = at + 8 <= data.length ? at + 12 + data.readUInt32BE(at) : data.length;
    if (data.toString("latin1", at + 4, at + 8) !== "IDAT") kept.push(data.subarray(at, end));
    at = end;
  }
  return Buffer.concat(kept);
}

/** Some editors save in UTF-16, where a search for a text would find nothing. */
export function decode(file: Buffer): string {
  const data = withoutPixels(file);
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

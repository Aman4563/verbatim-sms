/** The file with the answers. Lines are only added, and each is on the disk before anything goes on. */
import {
  closeSync,
  existsSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { dirname } from "node:path";
import type { Line } from "./types.ts";

function parse(text: string): Line | null {
  try {
    const line = JSON.parse(text) as Record<string, unknown>;
    const isAnswer =
      typeof line.messageId === "string" &&
      typeof line.labelHash === "string" &&
      ["right", "fixed", "unsure"].includes(line.verdict as string) &&
      (line.verdict !== "fixed" || typeof line.fix === "object") &&
      typeof line.seconds === "number";
    const isList = (value: unknown) =>
      Array.isArray(value) && value.every((item) => typeof item === "string");
    const isEvent =
      typeof line.undo === "string" ||
      (isList(line.shown) && isList(line.rows)) ||
      isList(line.again);
    return isAnswer || isEvent ? (line as unknown as Line) : null;
  } catch {
    return null;
  }
}

/** The end of a file whose last line was cut off, if it was. */
function split(text: string): { whole: string[]; rest: string } {
  const whole = text.split("\n");
  const rest = whole.pop() ?? "";
  return { whole, rest };
}

export function readLines(file: string): Line[] {
  if (!existsSync(file)) return [];
  const { whole, rest } = split(readFileSync(file, "utf8"));
  const lines = whole.map((text, i) => {
    const line = parse(text);
    if (line === null) throw new Error(`${file}, line ${i + 1}: this is not an answer`);
    return line;
  });
  // A crash while writing leaves half a line. The page was never told that it was saved.
  const last = parse(rest);
  return last === null ? lines : [...lines, last];
}

/** Writes bytes at the end of a file and says how many it wrote. */
type Write = (handle: number, data: Buffer) => number;

/** Either all lines are on the disk afterwards, or the file is as it was and this throws. */
export function appendLines(file: string, lines: Line[], write: Write = writeSync): void {
  if (lines.length === 0) return;
  const isNew = !existsSync(file);
  mkdirSync(dirname(file), { recursive: true });
  const handle = openSync(file, "a+");
  try {
    const old = readFileSync(file);
    const { rest } = split(old.toString("utf8"));
    // Half a line is what a crash left. It was never confirmed, so it goes.
    const isWhole = rest === "" || parse(rest) !== null;
    const size = isWhole ? old.length : old.lastIndexOf("\n") + 1;
    if (!isWhole) ftruncateSync(handle, size);
    const start = isWhole && rest !== "" ? "\n" : "";
    const data = Buffer.from(start + lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
    try {
      const written = write(handle, data);
      if (written !== data.length) throw new Error(`only ${written} of ${data.length} bytes fit`);
      fsyncSync(handle);
    } catch (error) {
      ftruncateSync(handle, size);
      throw new Error(`the answer could not be written: ${(error as Error).message}`);
    }
  } finally {
    closeSync(handle);
  }
  if (isNew) {
    // Without this the new file's name could still be lost if the power fails.
    const folder = openSync(dirname(file), "r");
    fsyncSync(folder);
    closeSync(folder);
  }
}

function isRunning(id: number): boolean {
  try {
    process.kill(id, 0);
    return true;
  } catch (error) {
    // Somebody else's process can't be signalled, but it runs.
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Whose lock it is, and in which folder it was made. */
function readLock(lock: string): { id: number; folder: string } | null {
  try {
    const [id = "", ...folder] = readFileSync(lock, "utf8").split("\n");
    return { id: Number(id), folder: folder.join("\n") };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/**
 * Keep a second program away from the file. Returns what gives it free again. A lock is replaced if a crash
 * left it behind, or if it came along when the folder was copied.
 */
export function lockFile(file: string): () => void {
  const lock = `${file}.lock`;
  mkdirSync(dirname(lock), { recursive: true });
  const folder = realpathSync(dirname(lock));
  const isOwn = () => {
    const now = readLock(lock);
    return now?.id === process.pid && now.folder === folder;
  };
  const release = () => {
    if (isOwn()) rmSync(lock, { force: true });
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      writeFileSync(lock, `${process.pid}\n${folder}`, { flag: "wx" });
      // Two programs that find the same old lock can each replace it. Only the later one has it then.
      if (isOwn()) return release;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const other = readLock(lock);
    if (other === null) continue;
    const { id } = other;
    if (other.folder === folder && Number.isInteger(id) && id > 0 && isRunning(id)) {
      throw new Error(
        `the page is already open in another program (process ${id}). Use that one, or stop it first. If no such program runs, delete ${lock}`,
      );
    }
    rmSync(lock, { force: true });
  }
  throw new Error(`${lock} can't be made`);
}

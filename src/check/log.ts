/** The file with the answers. Lines are only added, and each is on the disk before anything goes on. */
import {
  closeSync,
  existsSync,
  fsyncSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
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
    const isEvent =
      typeof line.undo === "string" || Array.isArray(line.shown) || Array.isArray(line.again);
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

export function appendLines(file: string, lines: Line[]): void {
  const isNew = !existsSync(file);
  mkdirSync(dirname(file), { recursive: true });
  const handle = openSync(file, "a+");
  try {
    const { rest } = split(readFileSync(file, "utf8"));
    let start = "";
    if (rest !== "" && parse(rest) !== null) start = "\n";
    else if (rest !== "")
      ftruncateSync(
        handle,
        Buffer.byteLength(readFileSync(file, "utf8")) - Buffer.byteLength(rest),
      );
    writeSync(handle, start + lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
    fsyncSync(handle);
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

/** The file of answers: nothing in it is lost, whatever happens to the program or the disk. */
import { spawnSync } from "node:child_process";
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { appendLines, lockFile, readLines } from "../src/check/log.ts";
import type { Line } from "../src/check/types.ts";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, fsyncSync: vi.fn(fs.fsyncSync), writeFileSync: vi.fn(fs.writeFileSync) };
});

const CACHE = join(import.meta.dirname, "..", ".cache");
const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});
function folder(): string {
  mkdirSync(CACHE, { recursive: true });
  const path = mkdtempSync(join(CACHE, "check-log-"));
  made.push(path);
  return path;
}
const three = [1, 2, 3].map(
  (n): Line => ({
    messageId: `en-atm-${n}`,
    labelHash: "a hash",
    verdict: "right",
    seconds: n,
    at: "2026-12-23T10:00:00.000Z",
  }),
);

describe("the file", () => {
  test("is forced onto the disk at every answer, and so is its name when it is new", () => {
    const file = join(folder(), "a.jsonl");
    appendLines(file, three.slice(0, 1));
    expect(fsyncSync).toHaveBeenCalledTimes(2);
    appendLines(file, three.slice(1, 2));
    expect(fsyncSync).toHaveBeenCalledTimes(3);
  });

  test("a line cut off by a crash is dropped, and the next answer starts a new line", () => {
    const file = join(folder(), "a.jsonl");
    const lines = three;
    appendLines(file, lines.slice(0, 2));
    appendFileSync(file, '{"messageId":"en-');
    expect(readLines(file)).toEqual(lines.slice(0, 2));
    appendLines(file, lines.slice(2));
    expect(readLines(file)).toEqual(lines);
  });

  test("a line that lacks only its end is kept", () => {
    const file = join(folder(), "a.jsonl");
    const lines = three;
    writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
    appendLines(file, lines);
    expect(readLines(file)).toEqual([...lines, ...lines]);
  });

  test.each([
    [
      "writes only a part",
      (handle: number, data: Buffer) => writeSync(handle, data.subarray(0, 40)),
    ],
    ["writes nothing", () => 0],
    [
      "fails after a part",
      (handle: number, data: Buffer) => {
        writeSync(handle, data.subarray(0, 40));
        throw new Error("ENOSPC");
      },
    ],
  ])("a full disk that %s leaves the file as it was, and says so", (_, write) => {
    const file = join(folder(), "a.jsonl");
    const lines = three;
    appendLines(file, lines.slice(0, 2));
    const before = readFileSync(file);
    expect(() => appendLines(file, lines.slice(2), write)).toThrow(/could not be written/);
    expect(readFileSync(file)).toEqual(before);
    appendLines(file, lines.slice(2));
    expect(readLines(file)).toEqual(lines);
  });

  test("only one program at a time may write to it", () => {
    const file = join(folder(), "a.jsonl");
    const release = lockFile(file);
    expect(() => lockFile(file)).toThrow(/already open.*process \d+/);
    release();
    lockFile(file)();
    // The process of this lock is gone, as after a crash.
    const gone = spawnSync("true").pid;
    writeFileSync(`${file}.lock`, `${gone}\n${realpathSync(join(file, ".."))}`);
    lockFile(file)();
    expect(existsSync(`${file}.lock`)).toBe(false);
    // Half a lock file, from a crash while it was made.
    writeFileSync(`${file}.lock`, "");
    lockFile(file)();
  });

  test("a copied folder opens, although the first one is still in use", () => {
    const [here, there] = [folder(), folder()];
    const release = lockFile(join(here, "a.jsonl"));
    copyFileSync(join(here, "a.jsonl.lock"), join(there, "a.jsonl.lock"));
    lockFile(join(there, "a.jsonl"))();
    expect(() => lockFile(join(here, "a.jsonl"))).toThrow(/already open/);
    release();
  });

  test("a program whose lock was replaced at the same moment gives way, and leaves the other's", () => {
    const file = join(folder(), "a.jsonl");
    const lock = `${file}.lock`;
    // Another running program writes its own number right after this one did.
    vi.mocked(writeFileSync).mockImplementationOnce(() => {
      writeFileSync(lock, `${process.ppid}\n${realpathSync(join(file, ".."))}`);
    });
    expect(() => lockFile(file)).toThrow(`process ${process.ppid}`);
    expect(existsSync(lock)).toBe(true);
    rmSync(lock);
    const release = lockFile(file);
    writeFileSync(lock, `${process.ppid}\n/elsewhere`);
    release();
    expect(existsSync(lock)).toBe(true);
  });

  test("damage in the middle stops everything instead of losing an answer", () => {
    const file = join(folder(), "a.jsonl");
    writeFileSync(file, "{}\n");
    expect(() => readLines(file)).toThrow("line 1");
  });
});

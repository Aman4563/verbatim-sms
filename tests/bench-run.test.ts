/** The run itself, on made-up messages: that it saves, goes on, refuses and stops as it should. */
import {
  appendFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import {
  codeHash,
  isQuiet,
  readOutcomes,
  runLateAgain,
  runTool,
  startAgain,
  writeResults,
} from "../src/bench/run.ts";
import { loadDev, OPEN_SETS } from "../src/bench/sets.ts";
import { ENTRIES, type Entry } from "../src/bench/tools.ts";
import { SetupError } from "../src/core/tool.ts";
import { FIELDS } from "../src/core/types.ts";
import { jvmTools } from "../src/tools/jvm.ts";
import { LOCKED } from "../src/tools/models.ts";
import { fakeEntry, NOTHING, other, PAID, payment, setOf } from "./fixtures/bench.ts";

let folder: string;
let places: { progress: string };
beforeEach(() => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "bench-test-"));
  places = { progress: join(folder, "progress") };
});
afterEach(() => rmSync(folder, { recursive: true }));

const messages = [
  payment("a", { sender: "VM-AXISBK-T" }),
  payment("b", { sender: "BANDHN" }),
  payment("c", { sender: "" }),
  other("d", { sender: "VM-AXISBK-T" }),
  other("e"),
];
const set = setOf(messages);
/** Trusts only senders that end in -S, and reads every message without a sender. */
const strict = () =>
  fakeEntry("strict", ({ sender, text }) =>
    (sender === null || sender.endsWith("-S")) && text.includes("debited") ? PAID : NOTHING,
  );
/** Every file under a folder with its content. */
const contents = (at: string) =>
  Object.fromEntries(
    readdirSync(at, { recursive: true, withFileTypes: true })
      .filter((item) => item.isFile())
      .map((item) => join(item.parentPath, item.name))
      .sort()
      .map((path) => [path.slice(at.length), readFileSync(path, "utf8")]),
  );
const results = (out: string, entries: Entry[], from = places) => {
  writeResults(join(folder, out), set, { ran: entries, expected: entries, all: entries }, from);
  return contents(join(folder, out));
};

test("each message is read with its sender, with the changed one, and without any", async () => {
  const entry = strict();
  expect(await runTool(entry, set, places)).toEqual({ done: 5, total: 5, read: 5 });
  results("out", [entry]);
  const rows = readOutcomes(join(folder, "out"), "dev", "strict");
  const short = rows.map(({ id, withSender, rule, right }) => [id, withSender, rule, right]);
  expect(short).toEqual([
    ["a", true, undefined, false],
    ["a", true, "ending", true],
    ["a", false, undefined, true],
    ["b", true, undefined, false],
    ["b", true, "bank-name", true],
    ["b", false, undefined, true],
    ["c", true, undefined, true],
    ["c", false, undefined, true],
    ["d", true, undefined, true],
    ["d", true, "ending", true],
    ["d", false, undefined, true],
    ["e", true, undefined, true],
    ["e", false, undefined, true],
  ]);
  const senders = new Set(entry.seen.map(({ sender }) => sender));
  expect(senders).toEqual(new Set(["VM-AXISBK-T", "VM-AXISBK-S", "BANDHN", "VM-BANDHN-S", null]));
  expect(entry).toMatchObject({ opened: 1, closed: 1 });
});

describe("a run in pieces", () => {
  test("gives the same files as one in one piece", async () => {
    const whole = strict();
    await runTool(whole, set, places);
    const expected = results("whole", [whole]);
    const parts = { progress: join(folder, "parts") };
    const piecewise = strict();
    for (let done = 0; done < 5; done += 2) await runTool(piecewise, set, parts, 2);
    expect(piecewise.opened).toBe(3);
    expect(results("parts-out", [piecewise], parts)).toEqual(expected);
    // Nothing is read twice.
    expect(piecewise.seen).toHaveLength(whole.seen.length);
    expect(await runTool(piecewise, set, parts)).toEqual({ done: 5, total: 5, read: 0 });
    expect(piecewise.opened).toBe(3);
  });

  test("goes on after a stop in the middle of writing", async () => {
    const whole = strict();
    await runTool(whole, set, places);
    const expected = results("whole", [whole]);
    const parts = { progress: join(folder, "parts") };
    const stopped = strict();
    await runTool(stopped, set, parts, 2);
    appendFileSync(join(parts.progress, "dev", "strict.jsonl"), '{"id":"c","outcomes":[{"id"');
    expect(await runTool(stopped, set, parts)).toEqual({ done: 5, total: 5, read: 3 });
    expect(results("parts-out", [stopped], parts)).toEqual(expected);
  });

  test("a file with a message twice is refused", async () => {
    const entry = strict();
    await runTool(entry, set, places, 1);
    const path = join(places.progress, "dev", "strict.jsonl");
    appendFileSync(path, `${readFileSync(path, "utf8").split("\n")[1]}\n`);
    await expect(runTool(entry, set, places)).rejects.toThrow("twice");
  });

  test("is refused after a change of the messages, the version or the code, until started again", async () => {
    const entry = strict();
    await runTool(entry, set, places, 2);
    const changed = { ...set, mark: "n".repeat(64) };
    await expect(runTool(entry, changed, places)).rejects.toThrow("--fresh");
    const newer = { ...entry, info: { ...entry.info, version: "1.1" } };
    await expect(runTool(newer, set, places)).rejects.toThrow("--fresh");
    const recoded = { ...entry, files: ["src/tools/naive.ts"] };
    await expect(runTool(recoded, set, places)).rejects.toThrow("--fresh");
    startAgain("dev", "strict", places);
    expect(await runTool(newer, set, places)).toEqual({ done: 5, total: 5, read: 5 });
  });
});

describe("what stops a run and what doesn't", () => {
  test("a SetupError stops it, and the message that it hit is read again later", async () => {
    let broken = true;
    const entry = fakeEntry("breaks", ({ text }) => {
      if (broken && text.startsWith("c")) throw new SetupError("the image is missing");
      return NOTHING;
    });
    await expect(runTool(entry, set, places)).rejects.toThrow(SetupError);
    expect(entry.closed).toBe(1);
    broken = false;
    expect(await runTool(entry, set, places)).toEqual({ done: 5, total: 5, read: 3 });
  });

  test("a SetupError in the repeat with another sender saves nothing of that message", async () => {
    const entry = fakeEntry("breaks", ({ sender }) => {
      if (sender === "VM-BANDHN-S") throw new SetupError("the image is missing");
      return NOTHING;
    });
    await expect(runTool(entry, set, places)).rejects.toThrow(SetupError);
    results("out", [entry]);
    const ids = readOutcomes(join(folder, "out"), "dev", "breaks").map(({ id }) => id);
    expect(new Set(ids)).toEqual(new Set(["a"]));
  });

  test("a tool that throws is written down as a failure, and the run goes on", async () => {
    const entry = fakeEntry("throws", ({ text }) => {
      throw new TypeError(text);
    });
    expect((await runTool(entry, set, places)).done).toBe(5);
    const files = JSON.stringify(results("out", [entry]));
    expect(files).toContain("threw");
    expect(files).not.toContain("Zebra");
    expect(files).not.toContain("debited");
  });
});

describe("the one more try after the time limit", () => {
  const late = { ...NOTHING, failed: "gave no answer in 2 seconds" };
  /** Too late for "a" as sent and for "c" without a sender, as long as it is slow. */
  const slowAt = (state: { slow: boolean }) =>
    fakeEntry("slow", ({ sender, text }) => {
      const hits =
        (text.startsWith("a") && sender === "VM-AXISBK-T") ||
        (text.startsWith("c") && sender === null);
      return state.slow && hits ? late : text.includes("debited") ? PAID : NOTHING;
    });

  test("reads only the late messages, once, and keeps both tries", async () => {
    const state = { slow: true };
    const entry = slowAt(state);
    await runTool(entry, set, places);
    const before = entry.seen.length;
    state.slow = false;
    expect(await runLateAgain(entry, set, places)).toEqual({
      again: 2,
      stillLate: 0,
      stopped: false,
    });
    expect(new Set(entry.seen.slice(before).map(({ text }) => text[0]))).toEqual(new Set("ac"));
    results("out", [entry]);
    const rows = readOutcomes(join(folder, "out"), "dev", "slow");
    const again = rows.filter((row) => row.again);
    // "c" has no sender, so both of its readings were the same and late.
    expect(again.map(({ id, withSender, right }) => [id, withSender, right])).toEqual([
      ["a", true, true],
      ["c", true, true],
      ["c", false, true],
    ]);
    expect(rows.filter(({ failure }) => failure === "late")).toHaveLength(3);
    expect(await runLateAgain(entry, set, places)).toEqual({
      again: 0,
      stillLate: 0,
      stopped: false,
    });
  });

  test("a second failure stays one, and there is no third try", async () => {
    const entry = slowAt({ slow: true });
    await runTool(entry, set, places);
    expect(await runLateAgain(entry, set, places)).toEqual({
      again: 2,
      stillLate: 2,
      stopped: false,
    });
    expect(await runLateAgain(entry, set, places)).toEqual({
      again: 0,
      stillLate: 0,
      stopped: false,
    });
  });

  test("a crash gets none", async () => {
    const entry = fakeEntry("crashes", () => ({ ...NOTHING, failed: "crashed" }));
    await runTool(entry, set, places);
    expect(await runLateAgain(entry, set, places)).toEqual({
      again: 0,
      stillLate: 0,
      stopped: false,
    });
    expect(entry.opened).toBe(1);
  });
  test("it stops the moment the computer stops being quiet, and no outcome is lost", async () => {
    const state = { slow: true };
    const entry = slowAt(state);
    await runTool(entry, set, places);
    state.slow = false;
    // Busy from the start: nothing is read again, and it says it stopped.
    const stopped = await runLateAgain(entry, set, places, () => false);
    expect(stopped).toEqual({ again: 0, stillLate: 0, stopped: true });
    // Quiet again: the late messages are read, and the earlier stop left nothing behind.
    expect(await runLateAgain(entry, set, places, () => true)).toMatchObject({
      again: 2,
      stopped: false,
    });
  });

  test("a computer is quiet up to half of its processors", () => {
    expect(isQuiet(4, 8)).toBe(true);
    expect(isQuiet(4.1, 8)).toBe(false);
  });
});

describe("the tools and the sets", () => {
  test("every connected tool is measured, and its files exist", () => {
    const ids = ENTRIES.map(({ info }) => info.id);
    expect(ids).toEqual(
      ["naive", "transaction-sms-parser", "omoi", "indian-bank", "smsledger"].concat(
        jvmTools.map(({ id }) => id),
        ["altslate", "altslate-shrunk", "indicfin"],
      ),
    );
    const hashes = ENTRIES.map((entry) => codeHash(entry));
    for (const hash of hashes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    // The two Kotlin tools share one container and one adapter.
    expect(new Set(hashes).size).toBe(ids.length - 1);
    for (const { info } of ENTRIES) {
      expect(info).not.toHaveProperty("read");
      expect(info).not.toHaveProperty("load");
    }
  });
  test("the code hash follows a file's contents, not only its name", () => {
    const repo = join(import.meta.dirname, "..");
    const dir = mkdtempSync(join(repo, ".cache", "hash-"));
    try {
      const rel = relative(repo, dir);
      writeFileSync(join(dir, "code.ts"), "a");
      const one = codeHash({ files: [rel] });
      expect(codeHash({ files: [rel] })).toBe(one);
      // Same name, other contents: the hash must change.
      writeFileSync(join(dir, "code.ts"), "b");
      expect(codeHash({ files: [rel] })).not.toBe(one);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
  test("the code hash covers every file of ours that a tool's adapter runs", () => {
    const repo = join(import.meta.dirname, "..");
    const copy = join(folder, "repo");
    for (const path of ["src", "tools", "adapters", "data/models.lock.json"])
      cpSync(join(repo, path), join(copy, path), { recursive: true });
    /** What a file imports, and what that imports. A type decides no answer. */
    const importedBy = (path: string, seen = new Set<string>()): string[] => {
      const code = readFileSync(join(repo, path), "utf8");
      for (const [, from = ""] of code.matchAll(/^import (?!type )[^;]*? from "(\.[^"]+)"/gm)) {
        const file = join(dirname(path), from);
        if (!seen.has(file)) importedBy(file, seen.add(file));
      }
      return [...seen];
    };
    const adapters: Record<string, string> = {
      "altslate-shrunk": "altslate",
      pennywise: "jvm",
      txnparse: "jvm",
    };
    for (const entry of ENTRIES) {
      const { id } = entry.info;
      const adapter = `src/tools/${adapters[id] ?? id}.ts`;
      const before = codeHash(entry, copy);
      const starts = LOCKED.some((model) => model.id === id) ? ["src/tools/models.ts"] : [];
      for (const file of [adapter, ...importedBy(adapter), ...starts]) {
        const place = join(copy, file);
        const code = readFileSync(place, "utf8");
        writeFileSync(place, `${code}\n`);
        expect(codeHash(entry, copy), `${id}: ${file}`).not.toBe(before);
        writeFileSync(place, code);
      }
    }
  });
  test("the closed set isn't one of the open ones", () => {
    expect(OPEN_SETS).not.toContain("sealed");
  });
  test("the public messages load, with an index that holds no text", () => {
    const dev = loadDev();
    expect(dev.messages).toHaveLength(360);
    expect(dev.leftOut).toEqual([]);
    const index = JSON.stringify(dev.index);
    for (const { text, sender, gold } of dev.messages) {
      expect(index).not.toContain(text.slice(0, 25));
      expect(index).not.toContain(`"${sender}"`);
      for (const name of gold.counterparty) expect(index).not.toContain(name);
    }
  });
  test("a field that a tool doesn't offer is known from its reading", async () => {
    const offered = FIELDS.filter((field) => field !== "accountTail");
    const entry = fakeEntry("three", () => ({ ...PAID, accountTail: null, offered }), { offered });
    await runTool(entry, setOf([payment("a")]), places);
    results("out", [entry]);
    const [row] = readOutcomes(join(folder, "out"), "dev", "three");
    expect(row).toMatchObject({ right: false, fields: { accountTail: "not-offered" } });
  });
});

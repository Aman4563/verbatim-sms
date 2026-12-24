/**
 * From the files of the jobs to the verdict on our smaller copy, over made-up readings of our public messages. A mistake
 * on this way would change what we publish without any test of a single part noticing it.
 */
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { collect } from "../scripts/collect.ts";
import { pack } from "../scripts/pack-run.ts";
import { report } from "../scripts/report.ts";
import type { CopyFile } from "../src/bench/extras.ts";
import type { Machine } from "../src/bench/packed.ts";
import { runTool, writeResults } from "../src/bench/run.ts";
import type * as Sets from "../src/bench/sets.ts";
import { type Indexed, loadOpen, type OpenSet } from "../src/bench/sets.ts";
import { ENTRIES, type Entry } from "../src/bench/tools.ts";
import type { ToolInput } from "../src/core/tool.ts";
import type { Reading } from "../src/core/types.ts";
import { LOCKED } from "../src/tools/models.ts";
import { NOTHING, PAID } from "./fixtures/bench.ts";

/**
 * Other people's messages aren't downloaded for the tests. So one of their sets is made up here, with as many messages,
 * payments and roots as the real one, because these counts are published and compared.
 */
vi.mock("../src/bench/sets.ts", async (original) => {
  const real = await original<typeof Sets>();
  const { default: counts } = await import("../data/outside-sets.json", { with: { type: "json" } });
  const { other, payment, setOf } = await import("./fixtures/bench.ts");
  const { messages, payments, roots } = counts["paisaparse-hard"];
  const theirs = setOf(
    Array.from({ length: messages }, (_, i) =>
      i < payments
        ? payment(`theirs-${i}`, { root: `root-${i % roots.payments}` })
        : other(`theirs-${i}`, { root: `root-${i % roots.all}` }),
    ),
    { name: "paisaparse-hard", mark: "a".repeat(64) },
  );
  const load = (name: OpenSet) => (name === theirs.name ? theirs : real.loadOpen(name));
  return { ...real, loadOpen: load };
});

// The report works out many intervals.
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
const quiet = { sets: ["dev"] as const, say: () => {} };
const both = { ...quiet, sets: ["dev", "paisaparse-hard"] as const };
type Asked = { sets: readonly OpenSet[] };
const MACHINE: Machine = {
  machine: "ubuntu-24.04-arm",
  processor: "Neoverse-N2",
  processors: 4,
  memoryBytes: 16_765_000_000,
  system: "Ubuntu 24.04.3 LTS",
  image: "ubuntu24-arm64 1.2",
  node: "v26.13.1",
  onnxruntime: "1.31.1",
  docker: "28.0.4",
  commit: "c".repeat(40),
  run: "1",
  files: {},
};

const dev = loadOpen("dev");
const ids = ["altslate", "altslate-shrunk"];
const messages = both.sets.flatMap((name) => loadOpen(name).messages);
const goldOf = new Map(messages.map(({ text, gold }, i) => [text, { gold, i }]));
/** Right but for the first messages. */
const wrongOn = (first: number) => (input: ToolInput) => {
  const { gold, i } = goldOf.get(input.text) ?? {};
  if (gold === undefined || i === undefined) throw new Error("another text");
  if (i < first) return gold.direction === "none" ? PAID : NOTHING;
  const [accountTail = null] = gold.accountTail;
  const [counterparty = null] = gold.counterparty;
  const { direction, amountPaise } = gold;
  return { direction, amountPaise, accountTail, counterparty, offered: NOTHING.offered } as Reading;
};

let folder: string;
/** The files of four jobs, with a copy that is wrong on so many messages. The original is wrong on 10. */
async function run(name: string, copyWrong: number, { sets } = quiet as Asked): Promise<string> {
  const out = join(folder, name);
  const entries = ids.map((id): Entry => {
    const entry = ENTRIES.find(({ info }) => info.id === id) as Entry;
    const read = wrongOn(id === "altslate" ? 10 : copyWrong);
    return { ...entry, open: () => ({ ...entry.info, read, close: async () => {} }) };
  });
  const places = { progress: join(out, "progress") };
  const all = { ran: entries, expected: entries, all: entries };
  for (const set of sets.map((name) => loadOpen(name))) {
    for (const entry of entries) await runTool(entry, set, places);
    writeResults(join(out, "bench", "results"), set, all, places);
  }
  const put = (path: string, value: unknown) => {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), JSON.stringify(value));
  };
  const tamil: string[] = [];
  const pieces = { same: 9, all: 10, sameAnswer: 8, tamil, originalAtLimit: 0, copyAtLimit: 0 };
  const model = LOCKED.find(({ id }) => id === "altslate-shrunk")?.files ?? [];
  const modelBytes = model.find(({ path }) => path === "model_int8.onnx")?.bytes;
  put("bench/pieces.json", {
    sizes: { modelBytes, tokenizerGzipBytes: 1 },
    sets: Object.fromEntries(sets.map((name) => [name, pieces])),
  });
  const time = {
    messages: 360,
    startMs: 1,
    middle: 1,
    most: 1,
    longest: 1,
    memoryBytes: 1,
    failed: 0,
  };
  for (const job of ["speed-1", "speed-2", "speed-3"])
    put(
      `${job}/speed.json`,
      ["none", ...ids].map((id) => ({ id, ...time })),
    );
  for (const job of ["bench", "speed-1", "speed-2", "speed-3"])
    pack(join(out, job), { ...quiet, sets, machine: () => MACHINE });
  return out;
}

/** What `collect` makes of a run, in a folder of its own. */
function collected(
  from: string,
  name: string,
  { sets } = quiet as Asked,
): { root: string; copy: CopyFile } {
  const root = join(folder, name);
  mkdirSync(join(root, "data"), { recursive: true });
  collect(from, { ...quiet, sets, tools: ids, root });
  return { root, copy: JSON.parse(readFileSync(join(root, "data", "shrunk-model.json"), "utf8")) };
}

let worse: string;
beforeAll(async () => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "collect-test-"));
  worse = await run("worse", 60);
});
afterAll(() => rmSync(folder, { recursive: true }));

describe("the verdict", () => {
  test("a copy that reads fewer right than its original is refused, and each has its own count", () => {
    const { copy } = collected(worse, "refused");
    expect(copy.all).toMatchObject({
      messages: 360,
      originalRight: 350,
      copyRight: 300,
      onlyOriginalRight: 50,
      onlyCopyRight: 0,
    });
    expect(copy.accepted).toBe(false);
    expect(copy.problems).toEqual(["it loses more than 1 point"]);
  });
  test("one that is nearly as good is accepted", async () => {
    const { copy } = collected(await run("close", 13), "accepted");
    expect([copy.all.originalRight, copy.all.copyRight]).toEqual([350, 347]);
    expect([copy.accepted, copy.problems]).toEqual([true, []]);
  });
  test("a run in which a tool is missing decides nothing, and nothing is written", () => {
    const root = join(folder, "half");
    mkdirSync(root);
    expect(() => collect(worse, { ...quiet, tools: [...ids, "indicfin"], root })).toThrow(
      "indicfin",
    );
    expect(() =>
      collect(worse, { ...quiet, sets: ["dev", "scam-text"], tools: ids, root }),
    ).toThrow("scam-text");
    expect(existsSync(join(root, "results"))).toBe(false);
  });
});

describe("a run must have read other people's messages with the labels that they have here", () => {
  let theirs: string;
  beforeAll(async () => {
    theirs = await run("theirs", 60, both);
  });
  /** The same run, as if its job had read other labels. That job packs its files itself, so every hash fits. */
  function relabelled(name: string, change: (items: Indexed[]) => void): string {
    const out = join(folder, name);
    const job = join(out, "bench");
    cpSync(theirs, out, { recursive: true });
    rmSync(join(job, "machine.json"));
    const place = join(job, "results", "messages", "paisaparse-hard.jsonl");
    const items = readFileSync(place, "utf8")
      .trim()
      .split("\n")
      .map((line): Indexed => JSON.parse(line));
    change(items);
    writeFileSync(place, items.map((item) => `${JSON.stringify(item)}\n`).join(""));
    pack(job, { ...both, machine: () => MACHINE });
    return out;
  }
  test("with the same ones it is taken in", () => {
    const { copy } = collected(
      relabelled("same", () => {}),
      "same labels",
      both,
    );
    expect(copy.all.messages).toBe(messages.length);
  });
  test.each([
    [
      "payments",
      (items: Indexed[]) => {
        const paid = items.find(({ payment }) => payment);
        const unpaid = items.find(({ payment, root }) => !payment && root === paid?.root);
        if (paid === undefined || unpaid === undefined) throw new Error("no such pair");
        [paid.payment, unpaid.payment] = [false, true];
      },
    ],
    [
      "languages",
      ([first]: Indexed[]) => {
        if (first !== undefined) first.lang = "hinglish";
      },
    ],
  ])("with other %s it is refused, although every count fits", (what, change) => {
    const from = relabelled(`other ${what}`, change);
    expect(() => collected(from, `refused ${what}`, both)).toThrow(
      "paisaparse-hard: these are other messages",
    );
    expect(existsSync(join(folder, `refused ${what}`, "results"))).toBe(false);
  });
});

describe("the report works the file about the copy out again", () => {
  const change = (root: string, edit: (copy: CopyFile) => void) => {
    const path = join(root, "data", "shrunk-model.json");
    const copy = JSON.parse(readFileSync(path, "utf8"));
    edit(copy);
    writeFileSync(path, JSON.stringify(copy));
  };
  test("from the outcomes, so that even figures that fit together are noticed", () => {
    const { root } = collected(worse, "changed");
    const command = (...args: string[]) => report(args, () => {}, root);
    expect(command()).toBeNull();
    expect(command("--check")).toBeNull();
    // As if the original were the copy.
    change(root, (copy) => {
      for (const counts of [copy.all, copy.apart.others, copy.sets.dev]) {
        if (counts === undefined) throw new Error("the counts are missing");
        [counts.originalRight, counts.copyRight] = [counts.copyRight, counts.originalRight];
        [counts.onlyOriginalRight, counts.onlyCopyRight] = [0, 50];
      }
      copy.accepted = true;
      copy.problems = [];
    });
    expect(command("--check")).toContain("data/shrunk-model.json");
    expect(command()).toContain("data/shrunk-model.json");
  });
  test("and as long as there are no outcomes, from its own figures", () => {
    const root = join(folder, "alone");
    mkdirSync(join(root, "data"), { recursive: true });
    const published = join(import.meta.dirname, "..", "data", "shrunk-model.json");
    const command = () => report(["--check"], () => {}, root);
    const place = join(root, "data", "shrunk-model.json");
    cpSync(published, place);
    expect(command()).toBeNull();
    // One figure at a time, whichever it is.
    const { size, limits, all, apart, sets } = JSON.parse(readFileSync(published, "utf8"));
    const numbersIn = (value: object, path: string[]): string[][] =>
      Object.entries(value).flatMap(([key, item]) =>
        typeof item === "number" ? [[...path, key]] : numbersIn(item, [...path, key]),
      );
    const figures = numbersIn({ size, limits, all, apart, sets }, []);
    expect(figures.length).toBeGreaterThan(70);
    for (const path of figures) {
      cpSync(published, place);
      change(root, (copy) => {
        const last = path.at(-1) ?? "";
        const inner = path
          .slice(0, -1)
          .reduce(
            (at, key) => at[key] as Record<string, unknown>,
            copy as never as Record<string, unknown>,
          );
        inner[last] = Number(inner[last]) + 1;
      });
      expect(command(), path.join(".")).toContain("data/shrunk-model.json");
    }
    cpSync(published, place);
    change(root, (copy) => {
      copy.accepted = !copy.accepted;
    });
    expect(command()).toContain("data/shrunk-model.json");
  });
});

describe("what a job may upload", () => {
  const [message] = dev.messages;
  test.each([
    ["the text of a message", { text: message?.text }],
    ["a value that a tool took", { fields: { counterparty: "ZEBRA LANTERNS" } }],
    ["an amount", { amountPaise: 73_125 }],
  ])("%s stops it, and its files don't become an upload", (name, more) => {
    const job = join(folder, `planted ${name}`);
    cpSync(join(worse, "bench", "results"), join(job, "results"), { recursive: true });
    const file = join(job, "results", "outcomes", "dev", "altslate.jsonl");
    const [first = "", ...rest] = readFileSync(file, "utf8").split("\n");
    writeFileSync(file, [JSON.stringify({ ...JSON.parse(first), ...more }), ...rest].join("\n"));
    expect(() => pack(job, { ...quiet, machine: () => MACHINE })).toThrow(
      /^results\/outcomes\/dev\/altslate\.jsonl, line 1: (?:an unknown|a number at)/,
    );
    expect(existsSync(join(job, "SHA256SUMS"))).toBe(false);
  });
});

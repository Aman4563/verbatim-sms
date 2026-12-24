/** What may leave a machine whose files anybody can download: IDs, names, results, counts, times and hashes. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { scanPrivacy } from "../scripts/privacy-scan.ts";
import { benchFile, benchOutcome } from "../src/bench/outcomes.ts";
import {
  checkSums,
  type Machine,
  machineFrom,
  oneMachine,
  stranger,
  sumsOf,
  wordsOf,
} from "../src/bench/packed.ts";
import { indexed, info, PAID, payment, setOf } from "./fixtures/bench.ts";

let folder: string;
beforeEach(() => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "packed-test-"));
});
afterEach(() => rmSync(folder, { recursive: true }));

const message = payment("p1");
const words = wordsOf([setOf([message])], [info("omoi", { knownBanks: ["Axis Bank"] })]);
const outcome = benchOutcome(message, {
  tool: "omoi",
  version: "1.0",
  withSender: true,
  reading: { ...PAID, amountPaise: 5 },
});
const line = JSON.parse(benchFile([outcome]));

describe("a file may only say what we know", () => {
  test("outcomes, the index and the list of tools do", () => {
    expect(stranger(line, words)).toBeNull();
    expect(stranger(indexed(message), words)).toBeNull();
    expect(stranger({ tools: [info("omoi", { knownBanks: ["Axis Bank"] })] }, words)).toBeNull();
    expect(stranger({ messages: "a".repeat(64), code: "0".repeat(64) }, words)).toBeNull();
  });
  test("counts, sizes and times may be numbers", () => {
    const speed = { id: "omoi", messages: 2117, failed: 0, startMs: 41, middle: 0.021 };
    expect(stranger([speed], words)).toBeNull();
    expect(stranger({ dev: { same: 5, all: 6, tamil: ["p1"] } }, words)).toBeNull();
  });
  test.each([
    ["a text", { ...line, text: message.text }],
    ["a value in place of a result", { ...line, fields: { amountPaise: "731.25" } }],
    ["an amount as a number", { ...line, amountPaise: 73125 }],
    ["an account as a number in a list", { tamil: [4417] }],
    ["a name as a key", { fields: { "ZEBRA LANTERNS": "right" } }],
    ["an ID that no set has", { ...line, id: "p9" }],
    ["a text in a place of its own", ["Rs 731.25 debited from A/c XX4417"]],
  ])("%s is found, and not repeated", (_, value) => {
    const place = stranger(value, words);
    expect(place).not.toBeNull();
    for (const word of ["731", "4417", "ZEBRA", "p9", "debited"]) expect(place).not.toContain(word);
  });
});

describe("the hashes", () => {
  beforeEach(() => {
    mkdirSync(join(folder, "results"));
    writeFileSync(join(folder, "results", "a.jsonl"), "1\n");
    writeFileSync(join(folder, "b.json"), "2\n");
    writeFileSync(join(folder, "SHA256SUMS"), sumsOf(folder));
  });
  test("name every file, and are read by sha256sum", () => {
    expect(readFileSync(join(folder, "SHA256SUMS"), "utf8")).toMatch(
      /^[0-9a-f]{64} {2}b\.json\n[0-9a-f]{64} {2}results\/a\.jsonl\n$/,
    );
    expect(() => checkSums(folder)).not.toThrow();
  });
  test("a changed, a missing and an added file are noticed", () => {
    writeFileSync(join(folder, "b.json"), "3\n");
    expect(() => checkSums(folder)).toThrow("b.json");
    writeFileSync(join(folder, "b.json"), "2\n");
    writeFileSync(join(folder, "c.json"), "2\n");
    expect(() => checkSums(folder)).toThrow("c.json");
    rmSync(join(folder, "c.json"));
    rmSync(join(folder, "results", "a.jsonl"));
    expect(() => checkSums(folder)).toThrow("results/a.jsonl");
  });
});

describe("all jobs of a run", () => {
  const machine: Machine = {
    machine: "ubuntu-24.04-arm",
    processor: "Neoverse-N2",
    processors: 4,
    memoryBytes: 16e9,
    system: "Ubuntu 24.04.3 LTS",
    image: "ubuntu24-arm64 1.2",
    node: "v26.13.1",
    onnxruntime: "1.31.1",
    docker: "28.0.4",
    commit: "c".repeat(40),
    run: "1",
    files: { "package-lock.json": "a".repeat(64) },
  };
  test("ran on the same type of machine, with the same code", () => {
    expect(oneMachine([machine, { ...machine, memoryBytes: 16.1e9 }])).toEqual(machine);
  });
  test.each([
    { machine: "ubuntu-24.04" },
    { processors: 8 },
    { node: "v26.13.2" },
    { onnxruntime: "1.31.0" },
    { commit: "d".repeat(40) },
    { run: "2" },
    { files: { "package-lock.json": "b".repeat(64) } },
  ])("or are refused: %o", (over) => {
    expect(() => oneMachine([machine, { ...machine, ...over }])).toThrow(
      `another ${Object.keys(over)[0]}`,
    );
  });
  test("its image's number doesn't look like a phone number", () => {
    const [name, version] = ["ubuntu24-arm64", "20261213.212.1"];
    const image = `${name} ${version}`;
    const text = JSON.stringify({ ...machine, image });
    expect(scanPrivacy(text)).not.toEqual([]);
    const taken = machineFrom(text);
    expect(taken).toEqual({ ...machine, image: `${name}, version ${version}` });
    expect(scanPrivacy(JSON.stringify(taken))).toEqual([]);
  });
  // GitHub gives machines of this type with more than one processor.
  test("the processor must be the same only where times are put together", () => {
    const other = { ...machine, processor: "Neoverse-V3" };
    expect(oneMachine([other, machine])).toEqual(other);
    expect(() => oneMachine([other, machine], { timed: true })).toThrow("another processor");
    expect(oneMachine([machine, machine, machine], { timed: true })).toEqual(machine);
  });
});

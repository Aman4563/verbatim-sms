import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { overMachines, type Speed, speedResult, timing } from "../src/bench/speed.ts";

describe("the times of one tool", () => {
  test("the middle one, the one that 95% stay under, and the longest", () => {
    const times = Array.from({ length: 200 }, (_, i) => 200 - i);
    expect(timing(times)).toEqual({ middle: 100, most: 190, longest: 200 });
    expect(timing([7])).toEqual({ middle: 7, most: 7, longest: 7 });
    // Rounded to a thousandth of a millisecond.
    expect(timing([1.23456, 2.34567, 3.45678]).middle).toBe(2.346);
  });
  test("nothing to time is a mistake", () => expect(() => timing([])).toThrow("no times"));
});

test("three machines: the middle one of the three, with the lowest and the highest", () => {
  expect(overMachines([3, 1, 2])).toEqual({ middle: 2, low: 1, high: 3 });
  expect(() => overMachines([1, 2])).toThrow("three machines");
});

describe("the result of three jobs", () => {
  const speed = (over: Partial<Speed>): Speed => ({
    id: "omoi",
    messages: 10,
    failed: 0,
    startMs: 40,
    middle: 1,
    most: 2,
    longest: 9,
    memoryBytes: 90e6,
    ...over,
  });
  const none = (memoryBytes: number) => ({ id: "none", messages: 10, memoryBytes }) as Speed;
  const jobs = [
    [none(70e6), speed({ middle: 3 })],
    [none(72e6), speed({ middle: 1, failed: 1 })],
    [none(71e6), speed({ middle: 2 })],
  ];
  test("each figure has its middle, its lowest and its highest", () => {
    const { messages, withoutTool, tools } = speedResult(jobs);
    expect(messages).toBe(10);
    expect(withoutTool).toEqual({ middle: 71e6, low: 70e6, high: 72e6 });
    expect(tools.omoi).toEqual({
      failed: 1,
      startMs: { middle: 40, low: 40, high: 40 },
      middle: { middle: 2, low: 1, high: 3 },
      most: { middle: 2, low: 2, high: 2 },
      longest: { middle: 9, low: 9, high: 9 },
      memoryBytes: { middle: 90e6, low: 90e6, high: 90e6 },
    });
  });
  test("a job without one of the tools, or with other messages, is refused", () => {
    expect(() => speedResult([...jobs.slice(0, 2), [none(1)]])).toThrow("omoi");
    expect(() => speedResult([...jobs.slice(0, 2), [none(1), speed({ messages: 9 })]])).toThrow(
      "messages",
    );
  });
});

test("each tool runs in a program of its own, and one line says how fast it was", () => {
  const script = join(import.meta.dirname, "..", "scripts", "speed.ts");
  const only = (id: string) => {
    const { stdout, status } = spawnSync(
      process.execPath,
      [script, "--only", id, "--sets", "dev", "--limit", "30"],
      { encoding: "utf8" },
    );
    expect(status).toBe(0);
    return JSON.parse(stdout);
  };
  const naive = only("naive");
  expect(Object.keys(naive).sort()).toEqual(
    ["failed", "id", "longest", "memoryBytes", "messages", "middle", "most", "startMs"].sort(),
  );
  expect(naive).toMatchObject({ id: "naive", messages: 30, failed: 0 });
  expect(naive.middle).toBeGreaterThan(0);
  expect(naive.startMs).toBeGreaterThan(naive.middle);
  // The same program without a tool, so that a reader can take off what Node itself needs.
  const none = only("none");
  expect(none).toEqual({ id: "none", messages: 30, memoryBytes: expect.any(Number) });
  expect(none.memoryBytes).toBeGreaterThan(20e6);
  expect(naive.memoryBytes).toBeGreaterThan(20e6);
});

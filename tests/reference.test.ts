/** A comparison with an author's own code that goes wrong must stop its job. No model and no Python runs here. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { sayCheck, sayCount } from "../scripts/reference.ts";

describe("a line about a comparison", () => {
  const before = process.exitCode;
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  beforeEach(() => {
    process.exitCode = undefined;
    log.mockClear();
  });
  afterEach(() => {
    process.exitCode = before;
  });

  test("says how many are the same, and lets the script go on if all are", () => {
    sayCount("altslate", 3, 3, "messages have the pieces of the author's tokenizer");
    sayCheck("the copy works", true);
    expect(log.mock.calls).toEqual([
      ["check: altslate, 3 of 3 messages have the pieces of the author's tokenizer"],
      ["check: the copy works"],
    ]);
    expect(process.exitCode).toBeUndefined();
  });
  test.each([
    ["one that differs", 2, 3],
    ["none that is the same", 0, 3],
    ["nothing to compare", 0, 0],
  ])("%s makes the script fail", (_, same, of) => {
    sayCount("indicfin", same, of, "answers are those of the author's own code");
    expect(log).toHaveBeenCalledWith(
      `check: indicfin, ${same} of ${of} answers are those of the author's own code`,
    );
    expect(process.exitCode).toBe(1);
  });
  test("a later line that is right doesn't take that back", () => {
    sayCheck("the copy is broken", false);
    sayCount("indicfin", 3, 3, "fixtures are up to date");
    expect(process.exitCode).toBe(1);
  });
});

test.each(["check-pieces", "check-models"])("%s has no other way to give a result", (name) => {
  const code = readFileSync(join(import.meta.dirname, "..", "scripts", `${name}.ts`), "utf8");
  expect(code).toMatch(/\bsayCount\(/);
  expect(code).not.toContain("check: ");
  expect(code).not.toContain("exitCode");
});

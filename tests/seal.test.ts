/** The seal of the closed test. It isn't in the repository, so all of this runs on a small made-up set. */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { publicFiles } from "../scripts/files.ts";
import { alike, brokenRules, layout } from "../scripts/seal-rules.ts";
import { leakFinder } from "../src/check/leaks.ts";
import { build, type Family, toJsonl } from "../src/messages/build.ts";
import {
  HASH_FILE,
  OPENING_FILE,
  openingProblem,
  openSealed,
  sealHash,
  sharedWith,
} from "../src/messages/seal.ts";
import { credit, nothing } from "../src/messages/slots.ts";
import { CLOSED, OPEN } from "./fixtures/closed-set.ts";

const messages = build(CLOSED, 1);
const [first, second] = CLOSED as [Family, Family];
let root: string;
let folder: string;

const git = (...args: string[]) =>
  execFileSync(
    "git",
    [
      "-c",
      "user.name=t",
      "-c",
      "user.email=t@example.com",
      "-c",
      "core.hooksPath=/dev/null",
    ].concat(args),
    { cwd: root, encoding: "utf8" },
  );
const write = (path: string, text: string) => writeFileSync(join(root, path), text);
const commit = () => {
  git("add", "data");
  git("commit", "--quiet", "--message", "data");
};
const opening = () => ({
  sealed: sealHash(folder),
  corrected: "c".repeat(64),
  tools: { "tool-a": "1.2.3", "tool-b": "0.4.0" },
  metric: "all four fields right",
  interval: { method: "bootstrap", resamples: 10_000 },
  bestTool: "tool-b",
});

beforeEach(() => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  root = mkdtempSync(join(cache, "seal-test-"));
  folder = join(root, ".sealed");
  mkdirSync(folder);
  mkdirSync(join(root, "data"));
  git("init", "--quiet");
  write(".sealed/families.ts", "export const SEED = 1;\n");
  write(".sealed/messages.jsonl", toJsonl(messages));
  write(HASH_FILE, `${sealHash(folder)}\n`);
});
afterEach(() => rmSync(root, { recursive: true }));

describe("the hash", () => {
  test("changes with one character in either file", () => {
    const before = sealHash(folder);
    write(".sealed/messages.jsonl", toJsonl(messages).replace("giraffe", "Giraffe"));
    const other = sealHash(folder);
    expect(other).not.toBe(before);
    write(".sealed/messages.jsonl", toJsonl(messages));
    expect(sealHash(folder)).toBe(before);
    write(".sealed/families.ts", "export const SEED = 2;\n");
    expect(new Set([before, other, sealHash(folder)]).size).toBe(3);
  });

  test("is the same for a copy, and answers added later don't change it", () => {
    const copy = join(root, "copy");
    cpSync(folder, copy, { recursive: true });
    write(".sealed/sealed.checks.jsonl", "{}\n");
    expect(sealHash(copy)).toBe(sealHash(folder));
  });

  test("needs both files", () => {
    rmSync(join(folder, "messages.jsonl"));
    expect(() => sealHash(folder)).toThrow("no messages.jsonl");
  });
});

describe("opening", () => {
  test("without permission throws", () => {
    commit();
    expect(() => openSealed({ root })).toThrow(`${OPENING_FILE} is not committed`);
  });

  test("with permission that nobody committed throws", () => {
    commit();
    write(OPENING_FILE, JSON.stringify(opening()));
    expect(() => openSealed({ root })).toThrow("is not committed");
    commit();
    write(OPENING_FILE, JSON.stringify({ ...opening(), bestTool: "tool-a" }));
    expect(() => openSealed({ root })).toThrow("not as it was committed");
  });

  test("with a valid, committed file gives the messages", () => {
    write(OPENING_FILE, JSON.stringify(opening()));
    commit();
    expect(openSealed({ root })).toEqual(messages);
  });

  test("throws if a sealed file has changed since", () => {
    write(OPENING_FILE, JSON.stringify(opening()));
    commit();
    write(".sealed/messages.jsonl", toJsonl(messages.slice(1)));
    expect(() => openSealed({ root })).toThrow("don't have the published hash");
  });

  test("throws if the file isn't JSON or isn't valid", () => {
    write(OPENING_FILE, "yes");
    commit();
    expect(() => openSealed({ root })).toThrow("not JSON");
    write(OPENING_FILE, "{}");
    commit();
    expect(() => openSealed({ root })).toThrow("not for this sealed test");
  });

  test.each<[string, object]>([
    ["not for this sealed test", { sealed: "a".repeat(64) }],
    ["no hash of the checked messages", { corrected: "soon" }],
    ["a version for each tool", { tools: {} }],
    ["a version for each tool", { tools: { "tool-b": "" } }],
    ["names no metric", { metric: " " }],
    ["no settings for the interval", { interval: {} }],
    ["no settings for the interval", { interval: { resamples: null } }],
    ["tool to beat is not in the list", { bestTool: "tool-c" }],
    ["our system is not a hash", { ourSystem: "v1" }],
  ])("is refused: %s", (reason, change) => {
    const valid = opening();
    expect(openingProblem(valid, valid.sealed)).toBeNull();
    expect(openingProblem({ ...valid, ourSystem: "d".repeat(64) }, valid.sealed)).toBeNull();
    expect(openingProblem({ ...valid, ...change }, valid.sealed)).toContain(reason);
  });

  test.each([null, "yes", 1, []])("%j is no opening", (value) => {
    expect(openingProblem(value, "a".repeat(64))).not.toBeNull();
  });
});

describe("wording", () => {
  test("a sealed skeleton in the public set is refused, without its text or the other's ID", () => {
    expect(sharedWith(messages, build(OPEN, 1))).toEqual([]);
    const twin: Family = { ...first, id: "fixture-open-twin", root: "twin", split: "dev" };
    const found = sharedWith(messages, build([...OPEN, twin], 2));
    expect(found).toEqual([{ family: first.id, reason: "same wording", score: 1 }]);
    expect(JSON.stringify(found)).not.toMatch(/giraffe|twin/);
  });

  test("two roots with one wording are found", () => {
    expect(alike(messages)).toEqual([]);
    const again = { ...second, id: "fixture-again", root: "fixture-again" };
    expect(alike(build([...CLOSED, again], 1)).join()).toContain("same wording");
  });

  // It reads every file, and results/ alone has 12 MB.
  test("no tracked file contains a sealed sentence", { timeout: 60_000 }, () => {
    const find = leakFinder({ families: CLOSED, seed: 1 }, { families: OPEN, seed: 1 });
    expect(find("data/notes.md", `Look: ${messages[0]?.text}`)).toContain("a text");
    // The made-up set itself is the only one that holds its wording.
    const holding = publicFiles().filter(({ path, text }) => find(path, text).includes("a text"));
    expect(holding.map(({ path }) => path)).toEqual(["tests/fixtures/closed-set.ts"]);
  });
});

describe("the rules for messages", () => {
  test("the made-up set breaks none", () => {
    expect(brokenRules(CLOSED, 1)).toEqual([]);
  });

  test.each<[string, Partial<Family>]>([
    ["is not marked as sealed", { split: "dev" }],
    ["typed by hand", { template: `${first.template} 1234` }],
    ["could be private", { template: `${first.template} +91 98${"7".repeat(8)}` }],
    ["stray spaces", { template: `${first.template} ` }],
    ["label that doesn't fit", { template: first.template.replace("{=swapped}", "swapped") }],
    ["label that doesn't fit", { template: `${first.template} {amount}` }],
    ["real bank, shop or app", { kind: "fraud-warning", gold: nothing }],
    ["a fake that comes from", { fromPhone: true }],
    ["payment ID beside no payment", { kind: "otp", gold: nothing, template: "{shop.vpa} {otp}" }],
    ["only the public set has", { banks: ["Bandhan Bank"] }],
    ["low-balance charge", { kind: "low-balance", gold: nothing }],
    ["day when banks are closed", { kind: "cheque", template: `${first.template} {date|dd MM}` }],
    ["dot under a Hindi letter", { template: `${first.template} \u091c\u093c` }],
    ['needs "खाते"', { template: `${first.template} खाता {acct.4} से` }],
    ["in Latin letters in Hindi", { lang: "hi", template: `${first.template} {bank}` }],
    ["without a reason", { template: "{=Paid} {amount} from {acct.4}" }],
  ])("finds a family that %s", (rule, change) => {
    const found = brokenRules([{ ...first, ...change }], 1);
    expect(found.join("\n")).toContain(rule);
    expect(found.join("\n")).not.toContain("giraffe");
  });

  test("a consumer number belongs to a supplier that uses one", () => {
    const bill = { ...first, money: "bill" as const, template: `${first.template} consumer no` };
    expect(brokenRules([bill], 1).join()).toContain("consumer number");
  });

  test("the counts say how many families use only unseen banks", () => {
    const some = [...CLOSED, { ...second, id: "x", root: "x", banks: ["HDFC Bank"], gold: credit }];
    const counts = layout(some);
    expect(counts).toMatchObject({ families: 4, messages: 20, roots: 4 });
    expect(counts.languages.en).toMatchObject({
      payments: 15,
      others: 5,
      onlyUnseenBanks: { payments: 2, others: 1 },
    });
    expect(counts.familiesByKind).toEqual({ otp: 1, transfer: 2, upi: 1 });
  });
});

/** The report as a command, over files that a run wrote with a made-up tool. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { bench } from "../scripts/bench.ts";
import { report } from "../scripts/report.ts";
import { fakeEntry, NOTHING } from "./fixtures/bench.ts";

// Each report works out many intervals.
vi.setConfig({ testTimeout: 120_000 });
let folder: string;
let out: string;
beforeEach(() => {
  const cache = join(import.meta.dirname, "..", ".cache");
  mkdirSync(cache, { recursive: true });
  folder = mkdtempSync(join(cache, "report-test-"));
  out = join(folder, "results");
});
afterEach(() => rmSync(folder, { recursive: true }));

const run = (...more: string[]) =>
  bench(["--set", "dev", "--out", out, "--progress", join(folder, "progress"), ...more], {
    entries: [fakeEntry("quiet", () => NOTHING)],
    say: () => {},
  });
const command = (...args: string[]) => report([...args, "--from", out], () => {});
const change = (path: string, edit: (text: string) => string) => {
  const file = join(out, path);
  writeFileSync(file, edit(readFileSync(file, "utf8")));
};

test("the check passes for what was written, and fails after any change", async () => {
  await run();
  expect(command("--check")).toContain("summary.json, report.md");
  expect(command()).toBeNull();
  expect(command("--check")).toBeNull();
  change("report.md", (text) => text.replace("# Results", "# Great results"));
  expect(command("--check")).toContain("report.md");
  expect(command()).toBeNull();
  // A changed outcome file is refused outright: its bytes no longer match the hash kept for the run.
  change("outcomes/dev/quiet.jsonl", (text) => text.replace('"right":false', '"right":true'));
  expect(() => command("--check")).toThrow("changed after the run");
});

test("without results there is nothing to check, but a report alone is refused", async () => {
  expect(command("--check")).toBeNull();
  expect(command()).toContain("no results");
  mkdirSync(out);
  writeFileSync(join(out, "report.md"), "# Results\n");
  expect(command("--check")).toContain("without the results");
});

test("a changed split is refused", async () => {
  await run();
  const index = readFileSync(join(out, "messages", "dev.jsonl"), "utf8");
  change("messages/dev.jsonl", (text) => text.replace('"payment":true', '"payment":false'));
  expect(() => command()).toThrow("have changed since the run");
  // One message fewer.
  writeFileSync(join(out, "messages", "dev.jsonl"), index.slice(index.indexOf("\n") + 1));
  expect(() => command()).toThrow("number of messages");
  writeFileSync(join(out, "messages", "dev.jsonl"), index);
  change("manifest.json", (text) => text.replaceAll(/"[0-9a-f]{64}"/g, `"${"0".repeat(64)}"`));
  expect(() => command()).toThrow("have changed since the run");
});

test("a run that isn't finished lists what is missing", async () => {
  await run("--limit", "358");
  expect(command()).toBeNull();
  const page = readFileSync(join(out, "report.md"), "utf8");
  expect(page).toMatch(/- Tool quiet on `dev`: `[\w-]+`, `[\w-]+`\n/);
  expect(page).toContain("- Tool quiet on `scam-text`: all messages");
});

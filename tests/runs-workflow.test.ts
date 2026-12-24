/** The jobs that measure run in public. These are the rules that keep them safe. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { parse } from "yaml";

const FOLDER = join(import.meta.dirname, "..", ".github", "workflows");
interface Step {
  name?: string;
  if?: string;
  uses?: string;
  run?: string;
  shell?: string;
  with?: Record<string, unknown>;
}
interface Job {
  "runs-on": string;
  "timeout-minutes": number;
  strategy?: { "max-parallel": number; matrix: Record<string, string[]> };
  steps: Step[];
}
const read = (name: string) => parse(readFileSync(join(FOLDER, name), "utf8"));
const runs = read("runs.yml");
const jobs = Object.values(runs.jobs) as Job[];
const steps = jobs.flatMap((job) => job.steps);

test("they start with a push to a branch of their own or by hand, never on a pull request or by the clock", () => {
  expect(runs.on).toEqual({ push: { branches: ["runs/**"] }, workflow_dispatch: null });
});

test("they may only read the repository, and get no secret", () => {
  expect(runs.permissions).toEqual({ contents: "read" });
  for (const job of jobs) expect(job).not.toHaveProperty("permissions");
  expect(readFileSync(join(FOLDER, "runs.yml"), "utf8")).not.toMatch(/secrets\.|GITHUB_TOKEN/);
});

test("all of them use the same type of machine, a few at a time, and none for long", () => {
  for (const job of jobs) {
    expect(job["runs-on"]).toBe("ubuntu-24.04-arm");
    expect(job["timeout-minutes"]).toBeLessThanOrEqual(300);
    expect(job.strategy?.["max-parallel"] ?? 1).toBeLessThanOrEqual(6);
  }
  expect(runs.env.MACHINE).toBe("ubuntu-24.04-arm");
});

describe("nothing but known lines gets into a log", () => {
  const FILTER = "node scripts/only-safe.ts bash -euo pipefail {0}";
  test("every step is behind the filter, unless it says otherwise", () => {
    expect(runs.defaults.run.shell).toBe(FILTER);
  });
  test("and only steps that install something do, before any message by other people is there", () => {
    for (const { steps: own } of jobs) {
      const open = own.filter(({ shell }) => shell !== undefined).map(({ run }) => run ?? "");
      const allowed =
        /^(?:npm ci --ignore-scripts|python -m pip install --require-hashes .*|npm run jvm-image|lscpu|free -m|df -h \/)$/;
      for (const line of open.flatMap((run) => run.trim().split("\n"))) {
        expect(line).toMatch(allowed);
      }
      const last = own.findLastIndex(({ shell }) => shell !== undefined);
      const messages = own.findIndex(({ run }) => run?.includes("outside-sets"));
      expect(messages).toBeGreaterThan(last);
    }
  });
});

test("a step that fails stops its job, so that nothing is uploaded after a check has refused it", () => {
  for (const job of jobs) {
    for (const part of [job, ...job.steps]) expect(part).not.toHaveProperty("continue-on-error");
    // A condition such as always() would go on after a failure.
    for (const { if: condition } of job.steps) {
      expect(condition ?? "matrix.job").toMatch(/^matrix\.job(?: [!=]= 'bench')?$/);
    }
    for (const step of job.steps.slice(-2)) expect(step).not.toHaveProperty("if");
  }
});

test("the adapters of the models are compared with the authors' own code", () => {
  const all = runs.jobs.prepare.steps.flatMap(({ run = "" }: Step) => run.trim().split("\n"));
  const checks = ["check-pieces", "check-models"].map((name) => `node scripts/${name}.ts`);
  expect(all).toEqual(expect.arrayContaining(checks));
});

test("only packed files leave a machine, and they are kept for 14 days", () => {
  for (const { steps: own } of jobs) {
    const uploads = own.filter(({ uses }) => uses?.startsWith("actions/upload-artifact@"));
    expect(uploads).toHaveLength(1);
    expect(own.at(-1)).toBe(uploads[0]);
    expect(own.at(-2)?.run).toBe('node scripts/pack-run.ts "$RUNNER_TEMP/run"');
    expect(uploads[0]?.with).toMatchObject({
      path: expect.stringMatching(/^\$\{\{ runner\.temp \}\}\/run$/),
      "retention-days": 14,
      "if-no-files-found": "error",
    });
  }
});

test("no model is kept for a later job", () => {
  for (const { uses, with: options } of steps) {
    expect(uses ?? "").not.toMatch(/cache/);
    if (uses?.startsWith("actions/setup-node@"))
      expect(options?.["package-manager-cache"]).toBe(false);
  }
});

test.each(readdirSync(FOLDER))("%s: every action is pinned, and leaves no login behind", (name) => {
  const all = (Object.values(read(name).jobs) as Job[]).flatMap((job) => job.steps);
  for (const { uses, with: options } of all) {
    if (uses === undefined) continue;
    expect(uses).toMatch(/^actions\/[a-z-]+@[0-9a-f]{40}$/);
    if (uses.startsWith("actions/checkout@")) expect(options?.["persist-credentials"]).toBe(false);
  }
});

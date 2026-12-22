/** What the answers add up to, and that none is ever lost. */
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test } from "vitest";
import { scanPrivacy } from "../scripts/privacy-scan.ts";
import { draftOf } from "../src/check/fix.ts";
import { appendLines, readLines } from "../src/check/log.ts";
import { blocksOf, labelHash, nextItem, screens } from "../src/check/queue.ts";
import { giveAnswer, replay, takeBack } from "../src/check/session.ts";
import { loadSplit } from "../src/check/splits.ts";
import { checkedMessages, enoughCaught, labelStatus, sharedFixes } from "../src/check/status.ts";
import type { Line, ToCheck } from "../src/check/types.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const ROOT = join(import.meta.dirname, "..");
const made: string[] = [];
afterEach(() => {
  for (const folder of made.splice(0)) rmSync(folder, { recursive: true });
});
function folder(): string {
  mkdirSync(join(ROOT, ".cache"), { recursive: true });
  const path = mkdtempSync(join(ROOT, ".cache", "check-test-"));
  made.push(path);
  return path;
}

const source = { families: DEV_FAMILIES, seed: DEV_SEED };
const messages = build(DEV_FAMILIES, DEV_SEED);
const all = screens(source);
const planted = all.filter((message) => message.planted);
const at = "2026-12-23T10:00:00.000Z";

type Decide = (message: ToCheck) => "right" | "unsure" | "fixed";
const attentive: Decide = (message) => (message.planted ? "fixed" : "right");

/** Answer until nothing is left, or `limit` times, as a person would through the page. */
function answerAll(decide: Decide, lines: Line[] = [], limit = Number.POSITIVE_INFINITY): Line[] {
  const log = [...lines];
  for (let i = 0; i < limit; i += 1) {
    const session = replay(source, log);
    const item = nextItem(session.messages, session.checks);
    if (item === null) break;
    const { planted, gold } = item.message;
    const verdict = decide(item.message);
    const draft = verdict === "fixed" ? draftOf(planted?.right ?? gold) : undefined;
    const added = giveAnswer(source, log, { key: item.hash, verdict, draft, seconds: 5 }, at);
    if (typeof added === "string") throw new Error(added);
    log.push(...added);
  }
  return log;
}
function statusOf(lines: Line[], options = {}) {
  const path = folder();
  appendLines(join(path, "dev.checks.jsonl"), lines);
  return labelStatus("dev", { folder: path, ...options });
}
const perfect = answerAll(attentive);

describe("status is earned", () => {
  test("generated until somebody has answered", () => {
    expect(labelStatus("dev", { folder: folder() })).toEqual({
      state: "generated",
      checked: 0,
      total: messages.length,
      corrected: 0,
      dropped: 0,
      seededCaught: 0,
      seededTotal: planted.length,
      blocksRepeated: 0,
    });
  });

  test("checked once every message is answered and the planted mistakes are caught", () => {
    expect(statusOf(perfect)).toMatchObject({
      state: "checked",
      checked: messages.length,
      total: messages.length,
      seededCaught: planted.length,
      seededTotal: planted.length,
    });
  });

  test("one unanswered row keeps partly", () => {
    const last = all.at(-1);
    expect(last?.planted).toBeUndefined();
    const lines = answerAll(attentive, [], all.length - 1);
    expect(statusOf(lines)).toMatchObject({ state: "partly", checked: messages.length - 1 });
  });

  test("a label that changed afterwards is unanswered again", () => {
    const lines = perfect.map((line) =>
      "messageId" in line && line.messageId === messages[0]?.id
        ? { ...line, labelHash: "old" }
        : line,
    );
    expect(statusOf(lines).state).toBe("partly");
  });

  test("a language can be asked about alone", () => {
    const early = perfect.slice(
      0,
      perfect.findIndex((line) => "messageId" in line && line.messageId.startsWith("hi-")),
    );
    expect(statusOf(early).state).toBe("partly");
    expect(statusOf(early, { langs: ["en", "hinglish"] }).state).toBe("checked");
    expect(statusOf(early, { langs: ["hi"] })).toMatchObject({ state: "generated", checked: 0 });
  });
});

describe("seeded errors", () => {
  test("79% caught is not enough, 80% is", () => {
    expect(enoughCaught(79, 100)).toBe(false);
    expect(enoughCaught(80, 100)).toBe(true);
    expect(enoughCaught(0, 0)).toBe(true);
  });

  test("never reach the data", () => {
    const { messages: kept } = checkedMessages(source, perfect);
    expect(kept).toEqual(messages);
    const careless = checkedMessages(
      source,
      answerAll(() => "right", [], all.length),
    );
    expect(careless.messages).toEqual(messages);
  });

  test("a fix that leaves the planted mistake in place is a miss", () => {
    const target = planted.find(({ planted }) => planted?.field === "accountTail");
    if (target?.planted === undefined) throw new Error("no such plant");
    const lines = perfect.map((line) =>
      "messageId" in line && line.messageId === target.id
        ? { ...line, fix: { ...target.gold, amountPaise: 1 } }
        : line,
    );
    expect(statusOf(lines).seededCaught).toBe(planted.length - 1);
  });

  test("unsure counts as caught, because the label would not be used", () => {
    expect(statusOf(answerAll((m) => (m.planted ? "unsure" : "right")))).toMatchObject({
      state: "checked",
      dropped: 0,
      seededCaught: planted.length,
    });
  });

  test("with too many missed, their blocks are asked again with other mistakes", () => {
    const main = all.filter(({ lang }) => lang !== "hi");
    const missed = new Set(
      main
        .filter((m) => m.planted)
        .slice(0, 4)
        .map(({ id }) => id),
    );
    const log = answerAll((m) => (missed.has(m.id) ? "right" : attentive(m)), [], main.length);
    const affected = blocksOf(all).flatMap((block, i) =>
      block.some(({ id }) => missed.has(id)) ? [i + 1] : [],
    );
    expect(log.at(-1)).toEqual({ again: affected, at });
    const { messages: now, checks } = replay(source, log);
    expect(nextItem(now, checks)?.block).toBe(affected[0]);
    expect(now.some(({ id }) => missed.has(id))).toBe(false);
    expect(statusOf(log)).toMatchObject({ state: "partly", blocksRepeated: affected.length });
    const end = answerAll(attentive, log);
    expect(end.length - log.length).toBeGreaterThan(affected.length * 20);
    expect(statusOf(end)).toMatchObject({ state: "checked", blocksRepeated: affected.length });
  });
});

describe("what the answers do to the labels", () => {
  const real = messages.filter(
    ({ gold }) => gold.direction === "debit" && gold.counterparty.length > 0,
  );
  const [first, second] = real as [ToCheck, ToCheck];
  /** `perfect`, with other answers for some messages. */
  const withAnswers = (change: Record<string, object>) =>
    perfect.map((line) =>
      "messageId" in line ? { ...line, ...change[line.messageId] } : line,
    ) as Line[];

  test("a fix replaces the label, and an unsure message is dropped", () => {
    const fix = { ...first.gold, amountPaise: 1 };
    const lines = withAnswers({
      [first.id]: { verdict: "fixed", fix },
      [second.id]: { verdict: "unsure" },
    });
    const { messages: kept, dropped } = checkedMessages(source, lines);
    expect(kept.find(({ id }) => id === first.id)?.gold).toEqual(fix);
    expect(kept).toHaveLength(messages.length - 1);
    expect(dropped).toEqual([second.id]);
    expect(statusOf(lines)).toMatchObject({ state: "checked", corrected: 1, dropped: 1 });
  });

  test("the same fix in several rows of a family is reported, because its wording is at fault", () => {
    const rows = messages.filter(({ family }) => family === first.family);
    const fixed = (row: ToCheck) => ({ verdict: "fixed", fix: { ...row.gold, counterparty: [] } });
    const change = (count: number) =>
      Object.fromEntries(rows.slice(0, count).map((row) => [row.id, fixed(row)]));
    expect(sharedFixes(source, withAnswers(change(1)))).toEqual([]);
    expect(sharedFixes(source, withAnswers(change(3)))).toEqual([
      { family: first.family, field: "counterparty", rows: 3 },
    ]);
  });
});

describe("taking an answer back", () => {
  test("goes back one message at a time, and stays taken back", () => {
    const log = answerAll(attentive, [], 5);
    for (const place of [5, 4, 3]) {
      const undo = takeBack(source, log, at);
      expect(undo).not.toBeNull();
      if (undo) log.push(undo);
      const { messages: now, checks } = replay(source, log);
      expect(nextItem(now, checks)?.place).toBe(place);
    }
  });

  test("a planted mistake that has been shown can't be answered again", () => {
    const block = blocksOf(all).find((b) => b.some((m) => m.planted)) as ToCheck[];
    const end = all.indexOf(block.at(-1) as ToCheck) + 1;
    let log = answerAll(() => "right", [], end);
    for (;;) {
      const undo = takeBack(source, log, at);
      if (undo === null) break;
      expect(planted.some(({ id }) => id === undo.undo)).toBe(false);
      log = [...log, undo];
    }
    expect(
      replay(source, log).checks.every(({ messageId }) =>
        planted.some(({ id }) => id === messageId),
      ),
    ).toBe(true);
  });

  test("nothing to take back", () => {
    expect(takeBack(source, [], at)).toBeNull();
  });
});

describe("an answer is refused", () => {
  const item = nextItem(all, []);
  const key = item?.hash ?? "";
  test.each([
    ["for another message", { key: labelHash(all[3] as ToCheck), verdict: "right", seconds: 1 }],
    ["with an unknown verdict", { key, verdict: "maybe", seconds: 1 }],
    ["as a fix without a label", { key, verdict: "fixed", seconds: 1 }],
    [
      "as a fix that changes nothing",
      { key, verdict: "fixed", draft: draftOf(item?.message.gold as ToCheck["gold"]), seconds: 1 },
    ],
    ["with a time that is no number", { key, verdict: "right", seconds: "long" }],
  ])("%s", (_, given) => {
    expect(typeof giveAnswer(source, [], given as never, at)).toBe("string");
  });
});

describe("the file", () => {
  test("a line cut off by a crash is dropped, and the next answer starts a new line", () => {
    const file = join(folder(), "a.jsonl");
    const lines = answerAll(attentive, [], 3);
    appendLines(file, lines.slice(0, 2));
    appendFileSync(file, '{"messageId":"en-');
    expect(readLines(file)).toEqual(lines.slice(0, 2));
    appendLines(file, lines.slice(2));
    expect(readLines(file)).toEqual(lines);
  });

  test("a line that lacks only its end is kept", () => {
    const file = join(folder(), "a.jsonl");
    const lines = answerAll(attentive, [], 2);
    writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
    appendLines(file, lines);
    expect(readLines(file)).toEqual([...lines, ...lines]);
  });

  test("damage in the middle stops everything instead of losing an answer", () => {
    const file = join(folder(), "a.jsonl");
    writeFileSync(file, "{}\n");
    expect(() => readLines(file)).toThrow("line 1");
  });
});

test("a finished file of answers can be published: nothing in it looks like a real person's", () => {
  // Every message fixed, so that every label's values are in the file.
  const lines = perfect.map((line) =>
    "messageId" in line
      ? { ...line, fix: all.find(({ id }) => id === line.messageId)?.gold }
      : line,
  );
  expect(scanPrivacy(lines.map((line) => JSON.stringify(line)).join("\n"))).toEqual([]);
});

describe("the sealed test stays out of git", () => {
  /** A small repository with a sealed test of six families. */
  function sealed({ ignored = true } = {}): string {
    const root = folder();
    execFileSync("git", ["init", "--quiet"], { cwd: root });
    writeFileSync(
      join(root, ".gitignore"),
      ignored ? readFileSync(join(ROOT, ".gitignore")) : "\n",
    );
    mkdirSync(join(root, ".sealed"));
    writeFileSync(
      join(root, ".sealed", "families.ts"),
      `import { DEV_FAMILIES } from ${JSON.stringify(join(ROOT, "src/messages/families/dev/index.ts"))};
export const FAMILIES = DEV_FAMILIES.slice(0, 6).map((family) => ({ ...family, split: "sealed" }));
export const SEED = 7;
`,
    );
    return root;
  }
  const untracked = (root: string) =>
    execFileSync("git", ["status", "--porcelain", "--untracked-files=all"], {
      cwd: root,
      encoding: "utf8",
    });

  test("its answers are written only where git doesn't look", () => {
    const root = sealed();
    const before = untracked(root);
    const { source: own, file } = loadSplit("sealed", { root });
    const [first] = screens(own);
    if (first === undefined) throw new Error("no messages");
    const lines = giveAnswer(own, [], { key: labelHash(first), verdict: "unsure", seconds: 2 }, at);
    appendLines(file, lines as Line[]);
    expect(file.startsWith(join(root, ".sealed"))).toBe(true);
    expect(untracked(root)).toBe(before);
    expect(existsSync(join(root, "labels"))).toBe(false);
    expect(labelStatus("sealed", { root })).toMatchObject({
      state: first.planted ? "generated" : "partly",
      total: 30,
    });
  });

  test("it won't open if git could pick it up", () => {
    expect(() => loadSplit("sealed", { root: sealed({ ignored: false }) })).toThrow("git");
    const root = sealed();
    execFileSync("git", ["add", "--force", ".sealed"], { cwd: root });
    expect(() => loadSplit("sealed", { root })).toThrow("git");
  });

  test("the scan finds its files and its texts in anything that git would publish", () => {
    const root = sealed();
    const scan = () => {
      try {
        execFileSync("node", [join(ROOT, "scripts/sealed-scan.ts")], {
          cwd: root,
          encoding: "utf8",
          stdio: "pipe",
        });
        return "";
      } catch (error) {
        return (error as { stdout: string }).stdout;
      }
    };
    expect(scan()).toBe("");
    const text = screens(loadSplit("sealed", { root }).source)[7]?.text ?? "";
    writeFileSync(join(root, "notes.md"), `Example:\n${text}\n`);
    expect(scan()).toContain("notes.md");
    expect(scan()).not.toContain(text.slice(0, 20));
    rmSync(join(root, "notes.md"));
    writeFileSync(join(root, "rows.jsonl"), JSON.stringify({ text }));
    expect(scan()).toContain("rows.jsonl");
    rmSync(join(root, "rows.jsonl"));
    execFileSync("git", ["add", "--force", ".sealed"], { cwd: root });
    expect(scan()).toContain(".sealed/families.ts");
  });

  test("nothing of it is tracked here", () => {
    expect(execFileSync("git", ["ls-files", ".sealed"], { cwd: ROOT, encoding: "utf8" })).toBe("");
  });
});

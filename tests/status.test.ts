/** What the answers add up to, and that none is ever lost. */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { scanPrivacy } from "../scripts/privacy-scan.ts";
import { draftOf } from "../src/check/fix.ts";
import { appendLines } from "../src/check/log.ts";
import { plantedIn } from "../src/check/plant.ts";
import {
  askOf,
  blocksOf,
  isHindi,
  labelHash,
  nextItem,
  repeatOf,
  screens,
} from "../src/check/queue.ts";
import { dueLines, giveAnswer, isCaught, keyOf, replay, takeBack } from "../src/check/session.ts";
import { loadSplit } from "../src/check/splits.ts";
import {
  checkedMessages,
  enoughCaught,
  labelStatus,
  type Status,
  severalUnsure,
  sharedFixes,
  statusFrom,
} from "../src/check/status.ts";
import type { Line, ToCheck } from "../src/check/types.ts";
import { build, DEV_SEED } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";
import { randomFrom } from "../src/messages/random.ts";

vi.setConfig({ testTimeout: 30_000 });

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
    const draft =
      verdict === "fixed" ? draftOf(planted?.right ?? gold, item.message.text) : undefined;
    const added = giveAnswer(
      source,
      log,
      { key: keyOf(item), verdict, draft, seconds: 5, sure: true },
      at,
    );
    if (!Array.isArray(added)) throw new Error(JSON.stringify(added));
    log.push(...added);
  }
  return log;
}
/** The same without the page: a whole round at a time, so that many runs can be tried. */
function runThrough(decide: Decide): Line[] {
  const log: Line[] = [];
  for (;;) {
    const { messages: now, checks } = replay(source, log);
    const open = now.filter(
      (message) =>
        !checks.some((c) => askOf({ id: c.messageId, repeat: c.repeat }) === askOf(message)),
    );
    if (open.length === 0) return log;
    for (const message of open) {
      const verdict = decide(message);
      log.push({
        messageId: message.id,
        labelHash: labelHash(message),
        verdict,
        seconds: 5,
        at,
        ...(message.repeat ? { repeat: true as const } : {}),
        ...(verdict === "fixed" && message.planted ? { fix: message.planted.right } : {}),
      });
    }
    log.push(...dueLines(source, log, at));
  }
}
function statusOf(lines: Line[], options = {}) {
  const path = folder();
  appendLines(join(path, "dev.checks.jsonl"), lines);
  return labelStatus("dev", { folder: path, ...options });
}
const perfect = answerAll(attentive);

const untouched = {
  finished: false,
  dropped: 0,
  seededCaught: 0,
  caughtByUnsure: 0,
  repeat: null,
  short: [],
};
const shortOf = ({ parts }: Status) => parts.map(({ short }) => short);

describe("status is earned", () => {
  test("generated until somebody has answered", () => {
    expect(labelStatus("dev", { folder: folder() })).toEqual({
      state: "generated",
      finished: false,
      checked: 0,
      total: messages.length,
      corrected: 0,
      dropped: 0,
      seededCaught: 0,
      seededTotal: planted.length,
      firstRoundRate: null,
      caughtByUnsure: 0,
      repeated: false,
      repeatCaught: 0,
      repeatTotal: 0,
      parts: [
        { ...untouched, name: "English and Hinglish", total: 315, seededTotal: 16, isWeak: false },
        { ...untouched, name: "Hindi", total: 45, seededTotal: 2, isWeak: true },
      ],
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

  test("one planted message without an answer keeps partly, and there is no rate yet", () => {
    for (const { id } of [planted[0], planted.at(-1)] as ToCheck[]) {
      const lines = perfect.filter((line) => !("messageId" in line && line.messageId === id));
      expect(statusOf(lines)).toMatchObject({
        state: "partly",
        finished: false,
        checked: messages.length,
        firstRoundRate: null,
      });
    }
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
    const early = answerAll(attentive, [], all.filter((m) => !isHindi(m)).length);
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
      answerAll(() => "right"),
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

  test("a fix is a catch if it gives at least one value, and only accepted ones", () => {
    const both = messages.find(({ family }) => family === "en-upi-credit-vpa") as ToCheck;
    const { gold } = both;
    const [name = "", id = ""] = gold.counterparty;
    expect(id).toContain("@");
    const caught = (field: "counterparty" | "accountTail", fix: string[], right = gold) =>
      isCaught(
        { ...both, planted: { field, right, why: "" } },
        {
          messageId: both.id,
          labelHash: "",
          verdict: "fixed",
          fix: { ...right, [field]: fix },
          seconds: 1,
          at,
        },
      );
    for (const fix of [[name], [id], [id, name], [name.toLowerCase()]]) {
      expect(caught("counterparty", fix), fix.join()).toBe(true);
    }
    for (const fix of [[], ["Somebody Else"], [name, "Somebody Else"]]) {
      expect(caught("counterparty", fix), fix.join()).toBe(false);
    }
    const two = messages.find(({ family }) => family === "en-debit-card-pos") as ToCheck;
    const [card = "", account = ""] = two.gold.accountTail;
    expect(caught("accountTail", [card], two.gold)).toBe(true);
    expect(caught("accountTail", [account], two.gold)).toBe(true);
    expect(caught("accountTail", [card, "0000"], two.gold)).toBe(false);
  });

  test("unsure counts as caught, because the label would not be used, and is counted apart", () => {
    expect(statusOf(answerAll((m) => (m.planted ? "unsure" : "right")))).toMatchObject({
      state: "checked",
      dropped: 0,
      firstRoundRate: 1,
      caughtByUnsure: planted.length,
    });
    const mixed = answerAll((m) => (m === planted[0] ? "unsure" : attentive(m)));
    expect(statusOf(mixed)).toMatchObject({ seededCaught: planted.length, caughtByUnsure: 1 });
  });
});

describe("blocks with missed mistakes come again once", () => {
  const main = all.filter((message) => !isHindi(message));
  const extra = (rows: ToCheck[]) => rows.filter((message) => message.planted);
  const missing =
    (ids: Set<string>): Decide =>
    (m) =>
      ids.has(m.id) ? "right" : attentive(m);
  const firstFour = new Set(
    extra(main)
      .slice(0, 4)
      .map(({ id }) => id),
  );

  test("every pair of blocks gets new mistakes with IDs of their own, in families of five", () => {
    const blocks = blocksOf(main).map((block) =>
      block.filter((m) => !m.planted).map(({ id }) => id),
    );
    for (const [i, one] of blocks.entries()) {
      for (const two of blocks.slice(i + 1)) {
        const again = repeatOf(source, [...one, ...two]);
        const had = new Set([...one, ...two].map((id) => id.replace(/-\d+$/, "")));
        const before = extra(main).filter(
          ({ family }) => had.has(family) && again.some((m) => m.family === family && !m.alone),
        );
        expect(new Set(again.map(askOf)).size).toBe(again.length);
        expect(extra(again)).toHaveLength(before.length);
        expect(new Set(extra(again).map(({ family }) => family)).size).toBe(before.length);
        for (const { text } of extra(again)) expect(all.some((m) => m.text === text)).toBe(false);
        for (const id of [...one, ...two]) expect(again.some((m) => m.id === id)).toBe(true);
        for (const family of new Set(again.filter((m) => !m.alone).map((m) => m.family))) {
          expect(again.filter((m) => m.family === family && !m.alone)).toHaveLength(5);
        }
      }
    }
  });

  test("the new mistakes go to families that had none, as long as there are enough", () => {
    const seen = new Set(all.map(({ text }) => text));
    const canHold = new Set(
      DEV_FAMILIES.filter((family) => plantedIn(family, DEV_SEED, 1, seen) !== null).map(
        ({ id }) => id,
      ),
    );
    let tried = 0;
    for (const block of blocksOf(main).slice(0, 12)) {
      const had = new Set(extra(block).map(({ family }) => family));
      const payments = block.filter(({ family }) => canHold.has(family));
      const fresh = new Set(
        payments.map(({ family }) => family).filter((family) => !had.has(family)),
      );
      if (had.size === 0 || fresh.size < had.size) continue;
      tried += 1;
      const again = extra(
        repeatOf(
          source,
          block.filter((m) => !m.planted).map(({ id }) => id),
        ),
      );
      for (const { family } of again) expect(had.has(family)).toBe(false);
    }
    expect(tried).toBeGreaterThan(2);
  });

  test("however the mistakes are missed, a run ends as checked or as short of the bar", () => {
    const ends = { checked: 0, short: 0 };
    for (let run = 0; run < 100; run += 1) {
      const random = randomFrom(`run ${run}`);
      const care = random.whole(0, 10);
      const log = runThrough((m) => {
        if (!m.planted) return random.whole(1, 60) === 1 ? "unsure" : "right";
        return random.whole(1, 10) <= care ? random.pick(["fixed", "unsure"]) : "right";
      });
      expect(log.filter((line) => "again" in line).length).toBeLessThanOrEqual(2);
      const status = statusFrom(source, log);
      expect(status.finished).toBe(true);
      expect(status.checked).toBe(status.total);
      if (status.state === "checked") ends.checked += 1;
      else {
        expect(status.state).toBe("partly");
        expect(shortOf(status).flat().length).toBeGreaterThan(0);
        ends.short += 1;
      }
    }
    expect(ends.checked).toBeGreaterThan(10);
    expect(ends.short).toBeGreaterThan(10);
  }, 60_000);

  test("a repeat with enough caught counts, and the published rate stays that of the first round", () => {
    const log = answerAll(missing(firstFour));
    expect(log.filter((line) => "again" in line)).toHaveLength(1);
    const status = statusOf(log);
    expect(status).toMatchObject({
      state: "checked",
      repeated: true,
      seededCaught: planted.length - 4,
      seededTotal: planted.length,
      firstRoundRate: (planted.length - 4) / planted.length,
    });
    expect(status.repeatCaught).toBe(status.repeatTotal);
    expect(status.repeatTotal).toBeGreaterThan(0);
  });

  test("a second failure ends the check short of the bar, with nothing asked a third time", () => {
    const log = answerAll((m) => (m.planted && !isHindi(m) ? "right" : attentive(m)));
    expect(log.filter((line) => "again" in line)).toHaveLength(1);
    expect(statusOf(log)).toMatchObject({ state: "partly", finished: true });
    expect(shortOf(statusOf(log))).toEqual([["caught"], []]);
    expect(statusOf(log, { langs: ["hi"] })).toMatchObject({ state: "checked", repeated: false });
    expect(statusOf(log, { langs: ["en", "hinglish"] })).toMatchObject({
      state: "partly",
      repeated: true,
    });
  });

  test("Hindi can't reopen English and Hinglish", () => {
    // Three missed is still enough there. With Hindi's two it would not be.
    const three = new Set(
      extra(main)
        .slice(0, 3)
        .map(({ id }) => id),
    );
    const log = answerAll((m) =>
      three.has(m.id) || (isHindi(m) && m.planted) ? "right" : attentive(m),
    );
    const again = log.flatMap((line) => ("again" in line ? line.again : []));
    expect(again.length).toBeGreaterThan(0);
    expect(again.every((id) => id.startsWith("hi-"))).toBe(true);
    expect(statusOf(log, { langs: ["en", "hinglish"] })).toMatchObject({
      state: "checked",
      repeated: false,
    });
    expect(statusOf(log)).toMatchObject({ state: "partly", finished: true });
  });

  test("the repeat has to be finished before anything is checked", () => {
    const log = answerAll(missing(firstFour), [], main.length + 3);
    expect(log.some((line) => "again" in line)).toBe(true);
    expect(statusOf(log, { langs: ["en", "hinglish"] })).toMatchObject({
      state: "partly",
      finished: false,
    });
  });

  test("fixes and unsure answers are kept as the starting point", () => {
    const start = answerAll(missing(firstFour), [], main.length);
    const ids = start.flatMap((line) => ("again" in line ? line.again : []));
    const fixable = messages.find(
      ({ id, gold }) => ids.includes(id) && gold.counterparty.length > 0,
    ) as ToCheck;
    const other = messages.find(({ id }) => ids.includes(id) && id !== fixable.id) as ToCheck;
    const fix = {
      ...fixable.gold,
      counterparty: [],
      spans: { ...fixable.gold.spans, counterparty: [] },
    };
    const log = start.map((line) => {
      if (!("messageId" in line)) return line;
      if (line.messageId === fixable.id) return { ...line, verdict: "fixed", fix } as Line;
      return line.messageId === other.id ? ({ ...line, verdict: "unsure" } as Line) : line;
    });
    // Kept even if the repeat is never finished.
    expect(statusFrom(source, log)).toMatchObject({ corrected: 1, dropped: 1 });
    let seen = 0;
    const lines = [...log];
    for (;;) {
      const session = replay(source, lines);
      const item = nextItem(session.messages, session.checks);
      if (item === null || !item.message.repeat) break;
      const before = session.current.get(item.message.id);
      let verdict: "right" | "unsure" = item.message.planted ? "unsure" : "right";
      if (item.message.id === fixable.id) {
        expect(before?.fix).toEqual(fix);
        seen += 1;
      } else if (item.message.id === other.id) {
        expect(before?.verdict).toBe("unsure");
        verdict = "unsure";
        seen += 1;
      }
      lines.push(
        ...(giveAnswer(source, lines, { key: keyOf(item), verdict, seconds: 1 }, at) as Line[]),
      );
    }
    expect(seen).toBe(2);
    // Enter on a label that was fixed keeps the fix.
    expect(
      checkedMessages(source, lines).messages.find(({ id }) => id === fixable.id)?.gold,
    ).toEqual(fix);
    expect(statusFrom(source, lines)).toMatchObject({ corrected: 1, dropped: 1 });
  });

  test("a fix can be turned back into the first label", () => {
    const start = answerAll(missing(firstFour), [], main.length);
    const { messages: now, checks } = replay(source, start);
    const item = nextItem(now, checks);
    if (item === null || item.message.planted) throw new Error("another message was expected");
    const { gold, text, id } = item.message;
    const log = start.map((line) =>
      "messageId" in line && line.messageId === id
        ? ({ ...line, verdict: "fixed", fix: { ...gold, amountPaise: 1 } } as Line)
        : line,
    );
    const added = giveAnswer(
      source,
      log,
      { key: keyOf(item), verdict: "fixed", draft: draftOf(gold, text), seconds: 1 },
      at,
    );
    expect(added).toMatchObject([{ messageId: id, verdict: "right", repeat: true }]);
    expect(statusFrom(source, [...log, ...(added as Line[])]).corrected).toBe(0);
  });
});

describe("at most 5% may be dropped", () => {
  const unsureAbout = (count: number, hindi: boolean) => {
    const part = messages.filter((message) => isHindi(message) === hindi);
    const ids = new Set(part.slice(0, count).map(({ id }) => id));
    return statusOf(answerAll((m) => (ids.has(m.id) ? "unsure" : attentive(m))));
  };
  test.each([
    ["English and Hinglish", false, 15],
    ["Hindi", true, 2],
  ])("in %s alone: 5%% is allowed, one more is not", (_, hindi, allowed) => {
    expect(unsureAbout(allowed, hindi)).toMatchObject({ state: "checked", dropped: allowed });
    const over = unsureAbout(allowed + 1, hindi);
    expect(over).toMatchObject({ state: "partly", finished: true });
    expect(shortOf(over)).toEqual(hindi ? [[], ["dropped"]] : [["dropped"], []]);
  });

  test("three unsure in Hindi don't touch English and Hinglish", () => {
    const hindi = messages.filter(isHindi).slice(0, 3);
    const log = answerAll((m) => (hindi.some(({ id }) => id === m.id) ? "unsure" : attentive(m)));
    expect(statusOf(log, { langs: ["en", "hinglish"] }).state).toBe("checked");
    expect(statusOf(log).state).toBe("partly");
  });

  test("a family with several unsure answers is reported, because fixes may have been refused there", () => {
    const five = messages.filter(({ family }) => family === "en-otp-card").map(({ id }) => id);
    const change = (count: number) =>
      perfect.map((line) =>
        "messageId" in line && five.slice(0, count).includes(line.messageId)
          ? { ...line, verdict: "unsure" }
          : line,
      ) as Line[];
    expect(severalUnsure(source, change(1))).toEqual([]);
    expect(severalUnsure(source, change(3))).toEqual([{ family: "en-otp-card", rows: 3 }]);
  });
});

describe("a line that a crash left out is added on the next start", () => {
  const four = new Set(planted.slice(0, 4).map(({ id }) => id));
  const log = answerAll(
    (m) => (four.has(m.id) ? "right" : attentive(m)),
    [],
    all.filter((m) => !isHindi(m)).length,
  );
  const added = log.slice(-2);
  test("both, or only the second", () => {
    expect(added.map((line) => Object.keys(line)[0])).toEqual(["shown", "again"]);
    expect(dueLines(source, log.slice(0, -2), at)).toEqual(added);
    expect(dueLines(source, log.slice(0, -1), at)).toEqual(added.slice(1));
    expect(dueLines(source, log, at)).toEqual([]);
    expect(dueLines(source, [], at)).toEqual([]);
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

  test("the answers from before a repeat are settled", () => {
    const early = planted.slice(0, 4);
    const end = all.filter((m) => !isHindi(m)).length;
    const log = answerAll((m) => (early.includes(m) ? "right" : attentive(m)), [], end);
    expect("again" in (log.at(-1) as Line)).toBe(true);
    expect(takeBack(source, log, at)).toBeNull();
    expect(takeBack(source, answerAll(attentive, log, 1), at)).toMatchObject({ repeat: true });
  });

  test("a block that is finished again after an undo is shown again", () => {
    const block = blocksOf(all)[0] ?? [];
    const log = answerAll(attentive, [], block.length);
    const undo = takeBack(source, log, at);
    const undone = [...log, undo as Line];
    expect(replay(source, undone).summary).toBeNull();
    const added = answerAll(attentive, undone, 1).slice(undone.length);
    expect(added.map((line) => Object.keys(line)[0])).toEqual(["messageId", "shown"]);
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
      {
        key,
        verdict: "fixed",
        draft: draftOf(item?.message.gold as ToCheck["gold"], item?.message.text ?? ""),
        seconds: 1,
      },
    ],
    ["with a time that is no number", { key, verdict: "right", seconds: "long" }],
  ])("%s", (_, given) => {
    expect(typeof giveAnswer(source, [], given as never, at)).toBe("string");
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

  test("nothing of it is tracked here", () => {
    expect(execFileSync("git", ["ls-files", ".sealed"], { cwd: ROOT, encoding: "utf8" })).toBe("");
  });
});

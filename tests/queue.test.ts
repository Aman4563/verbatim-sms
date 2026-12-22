/** Which message is asked next, and the planted mistakes among them. */
import { describe, expect, test } from "vitest";
import { draftOf, fixFrom, sameLabel } from "../src/check/fix.ts";
import { blocksOf, labelHash, nextItem, screens } from "../src/check/queue.ts";
import type { Check, ToCheck } from "../src/check/types.ts";
import { inWords, marksOf } from "../src/check/words.ts";
import type { Message } from "../src/core/types.ts";
import { build, DEV_SEED, PER_FAMILY } from "../src/messages/build.ts";
import { DEV_FAMILIES } from "../src/messages/families/dev/index.ts";

const source = { families: DEV_FAMILIES, seed: DEV_SEED };
const messages = build(DEV_FAMILIES, DEV_SEED);
const all = screens(source);
const planted = all.filter((message) => message.planted !== undefined);

const answer = (message: Message, verdict: Check["verdict"] = "right"): Check => ({
  messageId: message.id,
  labelHash: labelHash(message),
  verdict,
  seconds: 4,
  at: "2026-12-23T10:00:00.000Z",
});
/** The text that stands for each message, one per run of the same family. */
const runs = (items: ToCheck[], key: (item: ToCheck) => string) =>
  items.map(key).filter((value, i, list) => value !== list[i - 1]);

describe("the order", () => {
  test("holds every message once, with its own label", () => {
    const real = all.filter((message) => message.planted === undefined);
    expect(new Map(real.map((m) => [m.id, m.gold]))).toEqual(
      new Map(messages.map((m) => [m.id, m.gold])),
    );
    expect(real).toHaveLength(messages.length);
  });

  test("keeps families together, and Hindi last", () => {
    expect(runs(all, ({ family }) => family)).toHaveLength(DEV_FAMILIES.length);
    expect(runs(all, ({ lang }) => lang)).toEqual(["en", "hinglish", "hi"]);
  });

  test("is the same each time", () => {
    expect(screens({ ...source })).toEqual(all);
  });

  test("comes in blocks of 25, and no block mixes Hindi with the rest", () => {
    const blocks = blocksOf(all);
    expect(blocks.flat()).toEqual(all);
    for (const [i, block] of blocks.entries()) {
      const hindi = block.filter(({ lang }) => lang === "hi").length;
      expect([0, block.length]).toContain(hindi);
      const lastOfPart =
        i === blocks.length - 1 || (hindi === 0 && blocks[i + 1]?.[0]?.lang === "hi");
      if (!lastOfPart) expect(block).toHaveLength(25);
    }
  });
});

describe("nextItem", () => {
  test("goes on where the answers stop, and ends", () => {
    expect(nextItem(all, [])?.message).toBe(all[0]);
    const checks = all.slice(0, 7).map((message) => answer(message));
    expect(nextItem(all, checks)).toMatchObject({ message: all[7], block: 1, place: 8, size: 25 });
    expect(
      nextItem(
        all,
        all.map((message) => answer(message)),
      ),
    ).toBeNull();
  });

  test("changed label asks again", () => {
    const checks = all.map((message) => answer(message));
    const at = all.findIndex(
      ({ planted, gold }) => planted === undefined && gold.amountPaise !== null,
    );
    const old = all[at] as ToCheck;
    const changed = { ...old, gold: { ...old.gold, amountPaise: 1 } };
    expect(nextItem(all.with(at, changed), checks)?.message).toBe(changed);
    expect(nextItem(all.with(at, { ...old, text: `${old.text}.` }), checks)?.message.id).toBe(
      old.id,
    );
    // Neither the root nor the sender is part of what was checked.
    expect(nextItem(all.with(at, { ...old, root: "other" }), checks)).toBeNull();
  });

  test("the message before is given only within a family and a block", () => {
    for (const block of blocksOf(all)) {
      for (const [i, message] of block.entries()) {
        const before = all.slice(0, all.indexOf(message)).map((m) => answer(m));
        const previous = nextItem(all, before)?.previous ?? null;
        const same = block[i - 1]?.family === message.family;
        expect(previous).toBe(same ? block[i - 1] : null);
      }
    }
  });
});

describe("seeded errors", () => {
  test("appear at the set rate in each language, as extra messages", () => {
    for (const lang of ["en", "hinglish", "hi"]) {
      const real = messages.filter((message) => message.lang === lang).length;
      expect(planted.filter((message) => message.lang === lang)).toHaveLength(
        Math.round(real * 0.05),
      );
    }
    expect(all).toHaveLength(messages.length + planted.length);
  });

  test("are new messages, never a second copy of a real one", () => {
    const texts = new Set(messages.map(({ text }) => text));
    const ids = new Set(messages.map(({ id }) => id));
    for (const { text, id } of planted) {
      expect(texts.has(text)).toBe(false);
      expect(ids.has(id)).toBe(false);
    }
  });

  // Every family, several times, so that the rounds after the first are covered too.
  const many = Array.from({ length: 6 }, (_, round) => screens(source, { rate: 0.2, round }))
    .flat()
    .filter((message) => message.planted !== undefined);

  test("are wrong under the label guide, and the right label would be accepted as a fix", () => {
    expect(new Set(many.map(({ family }) => family)).size).toBeGreaterThan(60);
    for (const message of many) {
      const right = message.planted?.right;
      if (right === undefined) throw new Error("no right label");
      expect(sameLabel(message.gold, right), message.id).toBe(false);
      const fix = fixFrom(message, message.gold, draftOf(right));
      expect(fix.problem, `${message.id}: ${message.text}`).toBeNull();
      expect(sameLabel(fix.gold, right), message.id).toBe(true);
    }
  });

  test("look like any other label", () => {
    for (const { gold, text, kind, shownKind } of many) {
      const { note, parts } = inWords(gold, shownKind ?? kind);
      const sentence = parts.map((part) => part.text).join("");
      expect(sentence).not.toMatch(/undefined|isn't given/);
      if (gold.direction === "none" || gold.counterparty.length === 0) expect(note).not.toBeNull();
      if (gold.direction !== "none") {
        const amount = marksOf(gold).find(({ field }) => field === "amountPaise");
        expect(amount && text.slice(amount.start, amount.end)).toMatch(/\p{Nd}/u);
      }
    }
  });

  test("come in every field", () => {
    expect(new Set(many.map((m) => m.planted?.field))).toEqual(
      new Set(["direction", "amountPaise", "accountTail", "counterparty"]),
    );
    expect(new Set(planted.map((m) => m.planted?.field)).size).toBeGreaterThan(2);
  });

  test("stand at no fixed place in their family", () => {
    const places = planted.map((m) => all.filter(({ family }) => family === m.family).indexOf(m));
    expect(new Set(places).size).toBeGreaterThan(2);
    for (const place of places) expect(place).toBeLessThanOrEqual(PER_FAMILY);
  });

  test("are replaced in a block that is asked again, and nowhere else", () => {
    const blocks = blocksOf(all);
    const number = blocks.findIndex((block) => block.some((m) => m.planted)) + 1;
    const next = blocksOf(screens(source, { again: [[number]] }));
    const real = (block?: ToCheck[]) => block?.filter((m) => !m.planted).map(({ id }) => id);
    const extra = (block?: ToCheck[]) =>
      block?.filter((m) => m.planted).map(({ text }) => text) ?? [];
    expect(next.map((block) => block.length)).toEqual(blocks.map((block) => block.length));
    for (const [i, block] of next.entries()) {
      expect(real(block)).toEqual(real(blocks[i]));
      if (i !== number - 1) expect(extra(block)).toEqual(extra(blocks[i]));
      else for (const text of extra(block)) expect(extra(blocks[i])).not.toContain(text);
    }
  });
});

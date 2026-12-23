/** Which message is asked next, and the planted mistakes among them. */
import { describe, expect, test } from "vitest";
import { draftOf, fixFrom, sameLabel } from "../src/check/fix.ts";
import { plantedIn } from "../src/check/plant.ts";
import { blocksOf, labelHash, nextItem, screens } from "../src/check/queue.ts";
import type { Check, ToCheck } from "../src/check/types.ts";
import { inWords, marksOf } from "../src/check/words.ts";
import { toPaise } from "../src/core/normalise.ts";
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

  test("keeps families together, with English and Hinglish before Hindi", () => {
    const parts = [
      all.filter(({ lang }) => lang !== "hi"),
      all.filter(({ lang }) => lang === "hi"),
    ];
    expect(parts.flat()).toEqual(all);
    for (const part of parts) {
      const extra = part.filter((message) => message.planted).length;
      // The rows that made room for a planted one stand alone at the end.
      const together = part.slice(0, part.length - extra);
      const families = new Set(part.map(({ family }) => family)).size;
      expect(runs(together, ({ family }) => family)).toHaveLength(families);
      expect(runs(together, ({ lang }) => lang).length).toBeLessThanOrEqual(2);
      expect(part.slice(-extra).every((message) => !message.planted)).toBe(true);
    }
  });

  test("shows five screens of every family together, planted or not", () => {
    for (const { id } of DEV_FAMILIES) {
      const first = all.findIndex(({ family }) => family === id);
      const five = all.slice(first, first + PER_FAMILY);
      expect(
        five.every(({ family }) => family === id),
        id,
      ).toBe(true);
      expect(all[first + PER_FAMILY]?.family).not.toBe(id);
    }
  });

  test("a sort of message that the label guide has no reason for stops it", () => {
    const families = DEV_FAMILIES.map((family) =>
      family.id === "en-otp-card" ? { ...family, kind: "salary" } : family,
    );
    expect(() => screens({ families, seed: DEV_SEED })).toThrow("no reason from the label guide");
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

  // Every payment family, several times, so that the repeat is covered too.
  const many = Array.from({ length: 4 }, (_, round) =>
    DEV_FAMILIES.flatMap((family) => plantedIn(family, DEV_SEED, round, new Set()) ?? []),
  ).flat();

  test("are wrong under the label guide, and the right label would be accepted as a fix", () => {
    const payments = new Set(
      messages.filter((m) => m.gold.direction !== "none").map((m) => m.family),
    );
    expect(new Set(many.map(({ family }) => family))).toEqual(payments);
    for (const message of many) {
      const right = message.planted?.right;
      if (right === undefined) throw new Error("no right label");
      expect(sameLabel(message.gold, right), message.id).toBe(false);
      const fix = fixFrom(message, message.gold, draftOf(right, message.text));
      expect(fix.problem, `${message.id}: ${message.text}`).toBeNull();
      expect(sameLabel(fix.gold, right), message.id).toBe(true);
      expect(message.planted?.why).toMatch(/\d|says/);
    }
  });

  test("are wrong in the field that they name, and right in every other", () => {
    for (const { gold, planted } of many) {
      if (planted === undefined) throw new Error("not planted");
      expect(
        sameLabel({ ...gold, [planted.field]: planted.right[planted.field] }, planted.right),
      ).toBe(true);
    }
  });

  test("have the same form as the family's own labels", () => {
    const form = ({ gold, kind }: Message) => [
      gold.direction,
      gold.accountTail.map((digits) => digits.length),
      gold.counterparty.map((name) => name.includes("@")),
      inWords(gold, kind).note,
    ];
    for (const message of many) {
      const own = messages.find(({ family }) => family === message.family);
      expect(form(message), message.id).toEqual(form(own as Message));
      expect(marksOf(message.gold)).toHaveLength(marksOf((own as Message).gold).length);
    }
  });

  test("a wrong value that isn't in its place has to be picked anew, so opening a fix mends nothing", () => {
    for (const { gold, text } of many) {
      const draft = draftOf(gold, text);
      for (const { start, end } of draft.names)
        expect(gold.counterparty).toContain(text.slice(start, end));
      const amount = draft.amount && toPaise(text.slice(draft.amount.start, draft.amount.end));
      if (amount !== null) expect(amount).toBe(gold.amountPaise);
    }
  });

  test("a wrong name is in none of the family's messages, and a balance could be a payment", () => {
    let balances = 0;
    for (const { gold, family, planted } of many) {
      const own = messages.filter((message) => message.family === family);
      if (planted?.field === "counterparty") {
        const names = own.flatMap((message) => message.gold.counterparty);
        for (const name of gold.counterparty) expect(names).not.toContain(name);
      }
      if (planted?.why.includes("balance")) {
        balances += 1;
        const amounts = own.map((message) => message.gold.amountPaise ?? 0);
        expect(gold.amountPaise).toBeGreaterThan(Math.min(...amounts));
        expect(gold.amountPaise).toBeLessThan(Math.max(...amounts));
      }
    }
    expect(balances).toBeGreaterThan(0);
  });

  test("never repeat a text that has been seen", () => {
    for (const family of DEV_FAMILIES.slice(0, 10)) {
      const one = plantedIn(family, DEV_SEED, 0, new Set());
      if (one === null) continue;
      expect(plantedIn(family, DEV_SEED, 0, new Set([one.text]))?.text).not.toBe(one.text);
    }
  });

  test("come in every field but the direction, which would stand out", () => {
    const fields = ["amountPaise", "accountTail", "counterparty"];
    expect(new Set(many.map((m) => m.planted?.field))).toEqual(new Set(fields));
    expect(new Set(planted.map((m) => m.planted?.field))).toEqual(new Set(fields));
  });

  test("stand at no fixed place in their family", () => {
    const places = planted.map((m) => all.filter(({ family }) => family === m.family).indexOf(m));
    expect(new Set(places).size).toBeGreaterThan(2);
    for (const place of places) expect(place).toBeLessThan(PER_FAMILY);
  });
});

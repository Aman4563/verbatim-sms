import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { clusterInterval } from "../src/core/bootstrap.ts";
import { counterpartyOverlap, scoreMessage } from "../src/core/score.ts";
import { type Direction, FIELDS, type Gold, type Reading } from "../src/core/types.ts";

const gold = (changes: Partial<Gold> = {}): Gold => ({
  direction: "debit",
  amountPaise: 25000,
  accountTail: "4521",
  counterparty: ["Swiggy", "swiggy@examplebank"],
  spans: {},
  ...changes,
});
const reading = (changes: Partial<Reading> = {}): Reading => ({
  direction: "debit",
  amountPaise: 25000,
  accountTail: "4521",
  counterparty: "Swiggy",
  offered: [...FIELDS],
  ...changes,
});
const none = gold({ direction: "none", amountPaise: null, accountTail: null, counterparty: [] });
const nothing = { amountPaise: null, accountTail: null, counterparty: null };

const ALL_RIGHT = {
  direction: "right",
  amountPaise: "right",
  accountTail: "right",
  counterparty: "right",
};

describe("scoreMessage", () => {
  test("every field right is core exact", () => {
    expect(scoreMessage(gold(), reading())).toEqual({ coreExact: true, fields: ALL_RIGHT });
  });

  test.each<[string, Partial<Reading>, object]>([
    ["wrong direction", { direction: "credit" }, { direction: "wrong" }],
    ["missed payment", { direction: "none" }, { direction: "missing" }],
    ["wrong amount", { amountPaise: 25001 }, { amountPaise: "wrong" }],
    ["missing amount", { amountPaise: null }, { amountPaise: "missing" }],
    ["wrong account", { accountTail: "4522" }, { accountTail: "wrong" }],
    ["missing account", { accountTail: null }, { accountTail: "missing" }],
    ["blank account", { accountTail: " " }, { accountTail: "missing" }],
    ["wrong name", { counterparty: "Zomato" }, { counterparty: "wrong" }],
    ["missing name", { counterparty: null }, { counterparty: "missing" }],
    ["blank name", { counterparty: " - " }, { counterparty: "missing" }],
  ])("one mistake is not core exact: %s", (_, changes, fields) => {
    expect(scoreMessage(gold(), reading(changes))).toEqual({
      coreExact: false,
      fields: { ...ALL_RIGHT, ...fields },
    });
  });

  test("a value that the message doesn't give is invented", () => {
    const bare = gold({ amountPaise: null, accountTail: null, counterparty: [] });
    expect(scoreMessage(bare, reading())).toEqual({
      coreExact: false,
      fields: {
        direction: "right",
        amountPaise: "invented",
        accountTail: "invented",
        counterparty: "invented",
      },
    });
    expect(scoreMessage(bare, reading(nothing)).coreExact).toBe(true);
  });

  test("a zero amount is a value", () => {
    const zero = gold({ amountPaise: 0 });
    expect(scoreMessage(zero, reading({ amountPaise: 0 })).coreExact).toBe(true);
    expect(scoreMessage(zero, reading({ amountPaise: null })).fields.amountPaise).toBe("missing");
  });
});

describe("account", () => {
  test.each([
    ["4521", "4521", "right"],
    ["4521", "XX4521", "right"],
    ["4521", "501234564521", "right"],
    ["4521", "521", "right"],
    ["521", "4521", "right"],
    ["521", "521", "right"],
    ["4521", "9521", "wrong"],
    ["4521", "452", "wrong"],
    ["521", "4522", "wrong"],
    ["4521", "21", "wrong"],
    ["4521", "XXXX", "wrong"],
  ])("%s read as %s is %s", (accountTail, given, result) => {
    const score = scoreMessage(gold({ accountTail }), reading({ accountTail: given }));
    expect(score.fields.accountTail).toBe(result);
  });
});

describe("counterparty forms", () => {
  test.each([
    ["SWIGGY", "right"],
    ["swiggy@examplebank", "right"],
    ["Swiggy@ExampleBank.", "right"],
    ["Swiggy Instamart", "wrong"],
    ["Swigg", "wrong"],
    ["swiggy@exampleshop", "wrong"],
  ])("%s is %s", (counterparty, result) => {
    expect(scoreMessage(gold(), reading({ counterparty })).fields.counterparty).toBe(result);
  });

  test("a payment ID is wrong if the message only has the name", () => {
    const named = gold({ counterparty: ["Swiggy"] });
    const score = scoreMessage(named, reading({ counterparty: "swiggy@examplebank" }));
    expect(score.fields.counterparty).toBe("wrong");
  });

  test("overlap is measured apart from the score", () => {
    const accepted = ["Swiggy", "swiggy@examplebank"];
    expect(counterpartyOverlap(accepted, "SWIGGY.")).toBe(1);
    expect(counterpartyOverlap(accepted, "Swiggy Instamart")).toBeCloseTo(2 / 3);
    expect(counterpartyOverlap(["Ravi Kumar"], "Kumar Stores")).toBeCloseTo(1 / 2);
    expect(counterpartyOverlap(["Ravi Ravi"], "Ravi")).toBeCloseTo(2 / 3);
    expect(counterpartyOverlap(accepted, "Zomato")).toBe(0);
    expect(counterpartyOverlap(accepted, null)).toBe(0);
    expect(counterpartyOverlap([], "Zomato")).toBe(0);
  });
});

describe("none ignores fields", () => {
  test("an OTP read as none with an amount still scores as right", () => {
    const score = scoreMessage(none, reading({ direction: "none" }));
    expect(score).toEqual({ coreExact: true, fields: ALL_RIGHT });
  });

  test("values left in the label don't matter either", () => {
    const labelled = gold({ direction: "none" });
    expect(scoreMessage(labelled, reading({ direction: "none", ...nothing })).coreExact).toBe(true);
  });

  test("a false transaction invents its direction and each value it gives", () => {
    expect(scoreMessage(none, reading({ accountTail: null }))).toEqual({
      coreExact: false,
      fields: {
        direction: "invented",
        amountPaise: "invented",
        accountTail: "right",
        counterparty: "invented",
      },
    });
  });
});

describe("fields a tool doesn't offer", () => {
  const partial = { accountTail: null, offered: FIELDS.filter((f) => f !== "accountTail") };

  test("are never core exact on a payment, even if the message has no such value", () => {
    for (const accountTail of ["4521", null]) {
      expect(scoreMessage(gold({ accountTail }), reading(partial))).toEqual({
        coreExact: false,
        fields: { ...ALL_RIGHT, accountTail: "not-offered" },
      });
    }
  });

  test("don't matter when the answer is none", () => {
    expect(scoreMessage(none, reading({ ...partial, direction: "none" }))).toEqual({
      coreExact: true,
      fields: { ...ALL_RIGHT, accountTail: "not-offered" },
    });
  });

  test("a tool without a direction is never core exact", () => {
    const offered = FIELDS.filter((f) => f !== "direction");
    const score = scoreMessage(none, reading({ direction: "none", offered }));
    expect(score.coreExact).toBe(false);
    expect(score.fields.direction).toBe("not-offered");
  });
});

describe("a mistake of ours is an error, not a wrong answer", () => {
  test.each<[string, Gold, Reading]>([
    ["an amount that isn't whole paise", gold(), reading({ amountPaise: 1.1 * 100 })],
    ["a negative amount", gold(), reading({ amountPaise: -500 })],
    ["a value for a field that isn't offered", gold(), reading({ offered: ["direction"] })],
    ["a label with a two-digit account", gold({ accountTail: "21" }), reading()],
    ["a label with a masked account", gold({ accountTail: "XX4521" }), reading()],
    ["a label with a blank name", gold({ counterparty: ["-"] }), reading()],
    ["a label with part of a paisa", gold({ amountPaise: 0.5 }), reading()],
  ])("%s", (_, label, read) => {
    expect(() => scoreMessage(label, read)).toThrow();
  });
});

test("the score doesn't depend on the order of the messages", async () => {
  const direction = fc.constantFrom<Direction>("debit", "credit", "none");
  const item = fc.record({
    cluster: fc.constantFrom("a", "b", "c", "d"),
    gold: direction.map((d) => (d === "none" ? none : gold({ direction: d }))),
    reading: fc
      .record({ direction, counterparty: fc.constantFrom("Swiggy", "Zomato", null) })
      .map(reading),
  });
  type Item = typeof item extends fc.Arbitrary<infer T> ? T : never;
  const summary = (items: Item[]) =>
    clusterInterval(
      items.map((i) => ({
        cluster: i.cluster,
        stratum: i.cluster < "c" ? "payments" : "others",
        value: Number(scoreMessage(i.gold, i.reading).coreExact),
      })),
      { resamples: 200 },
    );
  const shuffled = fc
    .array(item, { minLength: 1, maxLength: 30 })
    .chain((items) =>
      fc.tuple(
        fc.constant(items),
        fc.shuffledSubarray(items, { minLength: items.length, maxLength: items.length }),
      ),
    );
  await fc.assert(
    fc.property(shuffled, ([items, other]) => {
      expect(summary(other)).toEqual(summary(items));
    }),
  );
});

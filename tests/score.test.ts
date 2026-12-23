import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { clusterInterval, intervalRows } from "../src/core/bootstrap.ts";
import {
  counterpartyOverlap,
  EXACT_COPY,
  lenientCounterparty,
  type Score,
  scoreMessage,
  separateUnscored,
  TWO_PAYMENTS,
} from "../src/core/score.ts";
import {
  type Direction,
  FIELDS,
  type Field,
  type Gold,
  type Message,
  type Reading,
} from "../src/core/types.ts";

const gold = (changes: Partial<Gold> = {}): Gold => ({
  direction: "debit",
  amountPaise: 25000,
  accountTail: ["4521"],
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
const none = gold({ direction: "none", amountPaise: null, accountTail: [], counterparty: [] });
const nothing = { amountPaise: null, accountTail: null, counterparty: null };

const ALL_RIGHT = {
  direction: "right",
  amountPaise: "right",
  accountTail: "right",
  counterparty: "right",
};

/** A score with nothing noted. Fields that aren't named are right. */
const scored = (fields: Partial<Score["fields"]>, blockedBy = Object.keys(fields) as Field[]) => ({
  coreExact: blockedBy.length === 0,
  blockedBy,
  fields: { ...ALL_RIGHT, ...fields },
  notes: [],
});

describe("scoreMessage", () => {
  test("every field right is core exact", () => {
    expect(scoreMessage(gold(), reading())).toEqual(scored({}));
  });

  test.each<[string, Partial<Reading>, Partial<Score["fields"]>]>([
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
    expect(scoreMessage(gold(), reading(changes))).toEqual(scored(fields));
  });

  test("a value that the message doesn't give is invented", () => {
    const bare = gold({ amountPaise: null, accountTail: [], counterparty: [] });
    expect(scoreMessage(bare, reading())).toEqual(
      scored({ amountPaise: "invented", accountTail: "invented", counterparty: "invented" }),
    );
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
    // The label holds the last 4 digits of whatever the message shows, so more may be shown.
    ["4521", "501234564521", "right"],
    ["521", "XX521", "right"],
    ["21", "XX21", "right"],
    ["4521", "9521", "wrong"],
    ["4521", "522", "wrong"],
    ["4521", "452", "wrong"],
    ["4521", "21", "wrong"],
    ["521", "522", "wrong"],
    ["521", "21", "wrong"],
    ["21", "22", "wrong"],
    ["21", "1", "wrong"],
    ["4521", "XXXX", "wrong"],
  ])("%s read as %s is %s", (accountTail, given, result) => {
    const score = scoreMessage(
      gold({ accountTail: [accountTail] }),
      reading({ accountTail: given }),
    );
    expect(score.fields.accountTail).toBe(result);
    expect(score.notes).toEqual([]);
  });

  test.each(["521", "XX521"])(
    "4521 read as %s is right, and a note says it is shorter",
    (given) => {
      const score = scoreMessage(gold(), reading({ accountTail: given }));
      expect(score).toEqual({
        ...scored({}),
        notes: ["accountTail has 3 digits where the message shows more"],
      });
    },
  );

  test.each([
    ["21", "4521"],
    ["21", "521"],
    ["521", "4521"],
    ["521", "501234564521"],
  ])("%s read as %s is wrong, and a note says that digits are invented", (accountTail, given) => {
    const score = scoreMessage(
      gold({ accountTail: [accountTail] }),
      reading({ accountTail: given }),
    );
    expect(score).toEqual({
      ...scored({ accountTail: "wrong" }),
      notes: ["accountTail has digits that the message doesn't show"],
    });
  });
});

describe("an account and a card in one message", () => {
  const both = gold({ accountTail: ["4521", "98"] });

  test.each([
    ["4521", "right", 0],
    ["XX98", "right", 0],
    ["521", "right", 1],
    ["7798", "wrong", 1],
    ["1234", "wrong", 0],
    [null, "missing", 0],
  ])("%s is %s", (accountTail, result, notes) => {
    const score = scoreMessage(both, reading({ accountTail }));
    expect(score.fields.accountTail).toBe(result);
    expect(score.notes).toHaveLength(notes);
  });
});

describe("a blank direction", () => {
  const blanks = [null, undefined, "", "  "].map((value) => [value as never]);
  const note = expect.stringContaining("direction");

  test.each(blanks)("%j counts as none if the tool gave nothing else", (direction) => {
    const empty = reading({ direction, amountPaise: null, accountTail: " ", counterparty: "" });
    expect(scoreMessage(none, empty)).toEqual(scored({}));
    expect(scoreMessage(gold(), empty).fields.direction).toBe("missing");
  });

  test.each(blanks)("%j is wrong beside any other value", (direction) => {
    const score = scoreMessage(none, reading({ direction }));
    expect(score.coreExact).toBe(false);
    expect(score.fields).toEqual({
      direction: "wrong",
      amountPaise: "invented",
      accountTail: "invented",
      counterparty: "invented",
    });
    expect(score.notes).toEqual([note]);
    for (const field of ["amountPaise", "accountTail", "counterparty"] as const) {
      const one = reading({ direction, ...nothing, [field]: reading()[field] });
      expect(scoreMessage(none, one).fields.direction).toBe("wrong");
      expect(scoreMessage(none, one).coreExact).toBe(false);
    }
    const payment = scoreMessage(gold(), reading({ direction }));
    expect(payment).toEqual({ ...scored({ direction: "wrong" }), notes: [note] });
  });

  test("a zero amount and a bad value are values too", () => {
    for (const amountPaise of [0, Number.NaN]) {
      const read = reading({ ...nothing, direction: null as never, amountPaise });
      expect(scoreMessage(none, read).fields.direction).toBe("wrong");
    }
  });
});

describe("counterparty forms", () => {
  test.each([
    ["SWIGGY", "right"],
    ["swiggy@examplebank", "right"],
    ["Swiggy@ExampleBank.", "right"],
    ["Swiggy Instamart", "wrong"],
    ["Swigg", "wrong"],
    ["and", "wrong"],
    ["none", "wrong"],
    ["swiggy@exampleshop", "wrong"],
  ])("%s is %s", (counterparty, result) => {
    expect(scoreMessage(gold(), reading({ counterparty })).fields.counterparty).toBe(result);
  });

  test("a payment ID is wrong if the message only has the name", () => {
    const named = gold({ counterparty: ["Swiggy"] });
    const score = scoreMessage(named, reading({ counterparty: "swiggy@examplebank" }));
    expect(score.fields.counterparty).toBe("wrong");
  });

  test.each([
    ["Anand Medical & General", "right"],
    ["ANAND MEDICAL AND GENERAL", "right"],
    ["Anand Medical", "wrong"],
    ["Anand Medical General", "wrong"],
    ["An&Medical and General", "wrong"],
  ])('"and" and "&" are the same: %s is %s', (counterparty, result) => {
    const shop = gold({ counterparty: ["Anand Medical and General"] });
    expect(scoreMessage(shop, reading({ counterparty })).fields.counterparty).toBe(result);
  });

  test('"and" and "&" are the same in the looser figures too', () => {
    const shop = gold({ counterparty: ["Anand Medical and General"] });
    const longer = reading({ counterparty: "Anand Medical & General Store" });
    expect(lenientCounterparty(shop, longer)).toBe("right");
    expect(counterpartyOverlap(shop.counterparty, "Anand Medical & General")).toBe(1);
  });

  test("overlap is measured apart from the score", () => {
    const accepted = ["Swiggy", "swiggy@examplebank"];
    expect(counterpartyOverlap(accepted, "SWIGGY.")).toBe(1);
    expect(counterpartyOverlap(accepted, "Swiggy Instamart")).toBeCloseTo(2 / 3);
    expect(counterpartyOverlap(["Ravi Kumar"], "Kumar Stores")).toBeCloseTo(1 / 2);
    expect(counterpartyOverlap(["Ravi Ravi"], "Ravi")).toBeCloseTo(2 / 3);
    expect(counterpartyOverlap(["Ravi"], "Ravi Ravi")).toBeCloseTo(2 / 3);
    expect(counterpartyOverlap(accepted, "Zomato")).toBe(0);
    expect(counterpartyOverlap(accepted, null)).toBe(0);
    expect(counterpartyOverlap([], "Zomato")).toBe(0);
  });
});

describe("none ignores fields", () => {
  test("an OTP read as none with an amount still scores as right", () => {
    const score = scoreMessage(none, reading({ direction: "none" }));
    expect(score).toEqual(scored({}));
  });

  test("values left in the label don't matter either", () => {
    const labelled = gold({ direction: "none" });
    expect(scoreMessage(labelled, reading({ direction: "none", ...nothing })).coreExact).toBe(true);
  });

  test("a label of none is not checked further, and an account left in it gives no note", () => {
    const rough = gold({
      direction: "none",
      amountPaise: 0.5,
      accountTail: ["1"],
      counterparty: [""],
    });
    expect(scoreMessage(rough, reading({ direction: "none" })).coreExact).toBe(true);
    const left = gold({ direction: "none" });
    expect(scoreMessage(left, reading({ direction: "none", accountTail: "521" })).notes).toEqual(
      [],
    );
  });

  test("a false transaction invents its direction and each value it gives", () => {
    expect(scoreMessage(none, reading({ accountTail: null }))).toEqual(
      scored({ direction: "invented", amountPaise: "invented", counterparty: "invented" }, [
        "direction",
      ]),
    );
  });
});

describe("fields a tool doesn't offer", () => {
  const partial = { accountTail: null, offered: FIELDS.filter((f) => f !== "accountTail") };

  test("are never core exact on a payment, even if the message has no such value", () => {
    for (const accountTail of [["4521"], []]) {
      expect(scoreMessage(gold({ accountTail }), reading(partial))).toEqual(
        scored({ accountTail: "not-offered" }),
      );
    }
  });

  test("don't matter when the answer is none", () => {
    expect(scoreMessage(none, reading({ ...partial, direction: "none" }))).toEqual(
      scored({ accountTail: "not-offered" }, []),
    );
  });

  test("a tool without a direction is never core exact", () => {
    const offered = FIELDS.filter((f) => f !== "direction");
    const score = scoreMessage(none, reading({ direction: "none", offered }));
    expect(score.coreExact).toBe(false);
    expect(score.fields.direction).toBe("not-offered");
  });
});

describe("a bad value from a tool is a wrong answer with a note", () => {
  // Tools are JavaScript or separate programs, so a value may not have the type it should.
  const bad = (value: unknown) => value as never;

  test.each<[string, Partial<Reading>, Field]>([
    ["part of a paisa", { amountPaise: 110.5 }, "amountPaise"],
    ["a negative amount", { amountPaise: -25000 }, "amountPaise"],
    ["not a number", { amountPaise: Number.NaN }, "amountPaise"],
    ["an amount as text", { amountPaise: bad("25000") }, "amountPaise"],
    ["an account as a number", { accountTail: bad(4521) }, "accountTail"],
    ["a name as an object", { counterparty: bad({ name: "Swiggy" }) }, "counterparty"],
    ["an unknown direction", { direction: bad("DEBIT") }, "direction"],
  ])("%s", (_, changes, field) => {
    const score = scoreMessage(gold(), reading(changes));
    expect(score).toEqual({ ...scored({ [field]: "wrong" }), notes: [expect.any(String)] });
    expect(score.notes[0]).toContain(field);
  });

  test("the noise of decimal arithmetic is not a bad value", () => {
    const score = scoreMessage(gold({ amountPaise: 110 }), reading({ amountPaise: 1.1 * 100 }));
    expect(score).toEqual(scored({}));
  });

  test("it is wrong, not invented, if the message has no such value", () => {
    const score = scoreMessage(gold({ amountPaise: null }), reading({ amountPaise: -1 }));
    expect(score.fields.amountPaise).toBe("wrong");
  });

  test("nothing at all is a missing value, not a bad one", () => {
    const score = scoreMessage(gold(), reading({ accountTail: bad(undefined) }));
    expect(score).toEqual(scored({ accountTail: "missing" }));
  });

  test("beside a correct none it is noted and does no harm", () => {
    const score = scoreMessage(none, reading({ direction: "none", amountPaise: Number.NaN }));
    expect(score).toEqual({ ...scored({}), notes: [expect.any(String)] });
  });

  test("a value for a field that isn't offered is noted", () => {
    const offered = FIELDS.filter((f) => f !== "accountTail");
    const score = scoreMessage(gold(), reading({ offered }));
    expect(score).toEqual({
      ...scored({ accountTail: "not-offered" }),
      notes: [expect.stringContaining("accountTail")],
    });
  });

  test("a note never repeats the value", () => {
    const score = scoreMessage(gold(), reading({ amountPaise: -98765, accountTail: bad(4321) }));
    expect(score.notes).toHaveLength(2);
    expect(score.notes.join()).not.toMatch(/98765|4321/);
  });

  test("the reported extras accept it too", () => {
    expect(counterpartyOverlap(["Swiggy"], bad(7))).toBe(0);
    expect(lenientCounterparty(gold(), reading({ counterparty: bad(7) }))).toBe("wrong");
  });
});

describe("a bad label is an error", () => {
  test.each<[string, Gold]>([
    ["a one-digit account", gold({ accountTail: ["4521", "1"] })],
    ["a five-digit account", gold({ accountTail: ["4521", "14521"] })],
    ["a masked account", gold({ accountTail: ["4521", "XX4521"] })],
    ["a blank name", gold({ counterparty: ["-"] })],
    ["part of a paisa", gold({ amountPaise: 0.5 })],
    ["an unknown direction", gold({ direction: "DEBIT" as never })],
  ])("%s", (_, label) => {
    expect(() => scoreMessage(label, reading())).toThrow("label");
  });
});

describe("lenient counterparty", () => {
  const lenient = (accepted: string[], counterparty: string | null) =>
    lenientCounterparty(gold({ counterparty: accepted }), reading({ counterparty }));

  test.each([
    ["the same name", ["Swiggy"], "SWIGGY", "right"],
    ["a longer name", ["Swiggy"], "Swiggy Instamart", "right"],
    ["a shorter name", ["Swiggy Instamart"], "instamart.", "right"],
    ["a name inside a payment ID", ["swiggy@examplebank"], "Swiggy", "right"],
    ["any accepted form", ["Ravi Kumar", "rk@examplebank"], "Ravi", "right"],
    ["three letters", ["Ola Cabs"], "Ola", "right"],
    ["two letters", ["LG Store"], "LG", "wrong"],
    ["two letters that are the whole name", ["LG"], "lg", "right"],
    ["shared words only", ["Ravi Kumar"], "Kumar Stores", "wrong"],
    ["part of a word", ["Coca-Cola"], "Ola", "wrong"],
    ["part of a word the other way", ["Ola"], "Coca-Cola", "wrong"],
    ["a cut-off word", ["Swiggy"], "Swigg", "wrong"],
    ["words with a gap", ["Ravi Kumar"], "Ravi S Kumar", "wrong"],
    ["words in another order", ["Ravi Kumar"], "Kumar Ravi Stores", "wrong"],
    ["three more words", ["Swiggy"], "Swiggy Instamart Pvt Ltd", "right"],
    ["four more words", ["Swiggy"], "to Swiggy Instamart Pvt Ltd", "wrong"],
    ["three fewer words", ["Swiggy Instamart Pvt Ltd"], "Swiggy", "right"],
    ["four fewer words", ["The Swiggy Instamart Pvt Ltd"], "Swiggy", "wrong"],
    ["a whole message", ["Swiggy"], "Rs.250.00 debited from A/c XX4521 to Swiggy", "wrong"],
    ["a Hindi name", ["राधा स्टोर"], "राधा", "right"],
    ["a Hindi name without its last vowel sign", ["राधा स्टोर"], "राध", "wrong"],
    ["no name", ["Swiggy"], null, "missing"],
    ["a name that isn't there", [], "Swiggy", "invented"],
    ["the bank part of a payment ID", ["swiggy@examplebank"], "examplebank", "wrong"],
    ["the same name at another bank", ["swiggy@examplebank"], "swiggy@exampleshop", "right"],
    ["two payment IDs at one bank", ["ravi@examplebank"], "asha@examplebank", "wrong"],
    ["generic words only", ["Ravi Stores Pvt Ltd"], "Pvt Ltd", "wrong"],
    ["generic words the other way", ["Bank of India"], "India", "wrong"],
    ["a generic word beside a real one", ["Ravi Stores Pvt Ltd"], "Ravi Stores", "right"],
    ["a generic name that is equal", ["Bank of India"], "BANK OF INDIA", "right"],
    ["a known weakness", ["Swiggy"], "not Swiggy but Zomato", "right"],
    ["no name where there is none", [], null, "right"],
  ])("%s", (_, accepted, given, result) => {
    expect(lenient(accepted, given)).toBe(result);
  });

  test("it never changes the score", () => {
    const score = scoreMessage(gold(), reading({ counterparty: "Swiggy Instamart" }));
    expect(score).toEqual(scored({ counterparty: "wrong" }));
  });

  test("a field that isn't offered stays not offered", () => {
    const offered = FIELDS.filter((f) => f !== "counterparty");
    expect(lenientCounterparty(gold(), reading({ counterparty: null, offered }))).toBe(
      "not-offered",
    );
  });
});

test("messages that can't be scored are set apart and can be counted", () => {
  const message = (id: string, kind: string): Message => ({
    id,
    split: "dev",
    family: id,
    root: id,
    bank: "Example Bank",
    reservedBank: false,
    lang: "en",
    kind,
    sender: "VM-EXMPLB",
    text: "",
    receivedOn: "2026-12-22",
    gold: gold(),
    origin: "invented",
  });
  const messages = [
    message("a", "payment"),
    message("b", EXACT_COPY),
    message("c", "otp"),
    message("d", TWO_PAYMENTS),
  ];
  const { scored: kept, unscored } = separateUnscored(messages);
  expect(kept.map(({ id }) => id)).toEqual(["a", "c"]);
  expect(unscored.map(({ id }) => id)).toEqual(["b", "d"]);
});

test("the score doesn't depend on the order of the messages", async () => {
  const direction = fc.constantFrom<Direction>("debit", "credit", "none");
  const item = fc
    .record({
      id: fc.uuid(),
      cluster: fc.constantFrom("a", "b", "c", "d"),
      reading: fc
        .record({ direction, counterparty: fc.constantFrom("Swiggy", "Zomato", null) })
        .map(reading),
    })
    .map((i) => ({ ...i, gold: i.cluster < "c" ? gold() : none }));
  type Item = typeof item extends fc.Arbitrary<infer T> ? T : never;
  const summary = (items: Item[]) =>
    clusterInterval(
      intervalRows(
        items.map((i) => ({
          message: { id: i.id, root: i.cluster, gold: i.gold } as Message,
          value: Number(scoreMessage(i.gold, i.reading).coreExact),
        })),
        "root",
      ),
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

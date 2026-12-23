/** The rule for training a model, from both sides of each of its limits. */
import { describe, expect, test } from "vitest";
import { type Candidate, gate } from "../src/bench/gate.ts";
import type { ToolInfo } from "../src/bench/tools.ts";
import { FIELDS } from "../src/core/types.ts";
import { info } from "./fixtures/bench.ts";

type Over = Partial<Omit<Candidate, "tool">> & { tool?: Partial<ToolInfo> };
const candidate = (id: string, over: Over = {}): Candidate => {
  const { tool, ...rest } = over;
  return {
    right: 500,
    withoutCounterparty: 500,
    total: 1000,
    missing: 0,
    waiting: 0,
    interval: null,
    ...rest,
    tool: info(id, tool),
  };
};
const at = (right: number, over: Over = {}) =>
  candidate("a", { right, withoutCounterparty: right, ...over });

describe("the limit of 92%", () => {
  test.each([
    [919, "train"],
    [920, "do-not-train"],
    [921, "do-not-train"],
    [0, "train"],
    [1000, "do-not-train"],
  ])("%i of 1000 right: %s", (right, state) => {
    expect(gate([at(right)], "checked")).toMatchObject({
      state,
      tool: "a",
      coreExact: right / 1000,
    });
  });
  test("compares whole numbers, so nothing is rounded up to the limit", () => {
    // 91.96% would be shown as 92.0%.
    expect(gate([at(2299, { total: 2500 })], "checked").state).toBe("train");
    expect(gate([at(2300, { total: 2500 })], "checked").state).toBe("do-not-train");
    // 23 of 25 is exactly 92%, which a computer can't write as a binary fraction.
    expect(gate([at(23, { total: 25 })], "checked").state).toBe("do-not-train");
  });
});

describe("waits", () => {
  test.each(["generated", "partly"] as const)(
    "if the labels are %s, whatever the score",
    (state) => {
      for (const right of [0, 919, 920, 1000]) {
        const verdict = gate([at(right)], state);
        expect(verdict.state).toBe("waiting");
        // Not even a hint at who leads.
        expect(Object.keys(verdict).sort()).toEqual(["reason", "state"]);
      }
    },
  );
  test("if a tool that could decide has a missing outcome or an open second try", () => {
    const good = candidate("b", { right: 990 });
    expect(gate([good, at(100, { missing: 1 })], "checked")).toMatchObject({
      state: "waiting",
      reason: expect.stringContaining("Tool a"),
    });
    expect(gate([good, at(100, { waiting: 1 })], "checked").state).toBe("waiting");
    expect(gate([good, at(100)], "checked").state).toBe("do-not-train");
  });
  test("but not for a tool that can't decide", () => {
    const large = at(100, { missing: 1, tool: { phoneSized: false } });
    expect(gate([candidate("b", { right: 990 }), large], "checked").state).toBe("do-not-train");
  });
  test("if no tool can decide, or none has read anything", () => {
    expect(gate([], "checked").state).toBe("waiting");
    expect(gate([at(0, { total: 0 })], "checked").state).toBe("waiting");
  });
});

describe("who can decide", () => {
  const low = candidate("b", { right: 300 });
  test.each<[string, Candidate]>([
    ["no account", at(999, { tool: { offered: FIELDS.filter((f) => f !== "accountTail") } })],
    ["no counterparty", at(999, { tool: { offered: FIELDS.filter((f) => f !== "counterparty") } })],
    ["over 65 MB", at(999, { tool: { phoneSized: false } })],
    ["our own dozen lines", { ...at(999), tool: info("naive") }],
  ])("a tool can't with: %s", (_, tool) => {
    expect(gate([tool, low], "checked")).toMatchObject({ state: "train", tool: "b" });
  });
  test("a tool that we may not host can", () => {
    expect(gate([at(999, { tool: { hostable: false } }), low], "checked").tool).toBe("a");
  });
  test("the highest one does, in any order", () => {
    const list = [candidate("b", { right: 930 }), candidate("c", { right: 940 }), low];
    for (const tools of [list, list.toReversed()]) {
      expect(gate(tools, "checked")).toMatchObject({ state: "do-not-train", tool: "c" });
    }
  });
});

describe("whether the counterparty alone decides", () => {
  test("yes, if a tool reaches 92% without it", () => {
    const verdict = gate([at(900, { withoutCounterparty: 920 })], "checked");
    expect(verdict).toMatchObject({ state: "train", counterpartyDecides: true });
  });
  test("no, if none does, or if the limit is reached anyway", () => {
    expect(gate([at(900, { withoutCounterparty: 919 })], "checked").counterpartyDecides).toBe(
      false,
    );
    expect(gate([at(930, { withoutCounterparty: 990 })], "checked").counterpartyDecides).toBe(
      false,
    );
  });
  test("yes, also if another tool than the highest does", () => {
    const other = candidate("b", { right: 100, withoutCounterparty: 950 });
    expect(gate([at(900), other], "checked").counterpartyDecides).toBe(true);
  });
});

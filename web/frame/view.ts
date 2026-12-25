/** Draws the readings side by side: a card for each tool, or a column where there is room. */
import { marksOf } from "../../src/check/words.ts";
import { type CheckResult, runChecks } from "../../src/core/checks.ts";
import { accountDigits, toPaise } from "../../src/core/normalise.ts";
import { type FieldResult, scoreMessage } from "../../src/core/score.ts";
import { FIELDS, type Field, type Gold, type Reading } from "../../src/core/types.ts";
import { agreementOn } from "./agree.ts";
import { element, icon } from "./dom.ts";
import { forTools } from "./message.ts";
import { FIELD_NAMES, shown } from "./words.ts";
import type { PackedTool } from "./workers.ts";

/** One of our messages. Its right answer is known, as far as its label can be trusted. */
export interface Sample {
  id: string;
  /** What the button says. */
  name: string;
  text: string;
  sender: string;
  gold: Gold;
}

const CROSS = "M4 4l8 8M12 4l-8 8";
/** Each result has a sign and a word, because a colour alone says nothing to many people. */
const RESULTS: Record<FieldResult, { mark: string; word: string; sign?: string }> = {
  right: { mark: "right", word: "Right", sign: "M2.5 8.5l3.5 3.5 7.5-8" },
  wrong: { mark: "wrong", word: "Wrong", sign: CROSS },
  // The message has no such value, so any answer is wrong.
  invented: { mark: "wrong", word: "Wrong", sign: CROSS },
  missing: { mark: "missed", word: "Missed", sign: "M8 3.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" },
  "not-offered": { mark: "none", word: "Never gives one" },
};
const NO_ANSWER = { mark: "wrong", word: "No answer", sign: CROSS };
/** Other values change nothing if a tool says, rightly, that nothing was paid. */
const NOT_COUNTED = { mark: "none", word: "Not counted" };

const COUNTS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (count: number) => COUNTS[count] ?? String(count);

interface Cell {
  root: HTMLElement;
  value: HTMLElement;
  mark: HTMLElement;
}

interface Card {
  root: HTMLElement;
  title: HTMLElement;
  count: HTMLElement;
  cells: Record<Field, Cell>;
  checks: HTMLElement;
}

function makeCell(label: string, attributes: Record<string, string>): Cell {
  const value = element("span", { class: "value" });
  const mark = element("span", { class: "mark" });
  const root = element(
    "div",
    { class: "cell", ...attributes },
    element("dt", {}, label),
    element("dd", {}, value),
    element("dd", {}, mark),
  );
  return { root, value, mark };
}

function makeCard(place: HTMLElement, title: string, attributes: Record<string, string>): Card {
  const heading = element("h3", {}, title);
  const count = element("p", { class: "count" });
  const cells = Object.fromEntries(
    FIELDS.map((field) => [field, makeCell(FIELD_NAMES[field], { "data-field": field })]),
  ) as Record<Field, Cell>;
  const checks = makeCell("Our checks", { class: "cell checks" });
  const list = element("dl", {}, ...FIELDS.map((field) => cells[field].root), checks.root);
  const root = element("section", attributes, element("header", {}, heading, count), list);
  place.append(root);
  return { root, title: heading, count, cells, checks: checks.value };
}

function fill(
  cell: Cell,
  value: string | null,
  result?: { mark: string; word: string; sign?: string },
) {
  // A tool that never gives a value didn't find nothing. It doesn't look.
  cell.value.textContent = value ?? (result === RESULTS["not-offered"] ? "" : "nothing");
  cell.value.classList.toggle("nothing", value === null);
  cell.root.dataset.mark = result?.mark ?? "";
  const sign = result?.sign === undefined ? [] : [icon(result.sign)];
  cell.mark.replaceChildren(...sign, result?.word ?? "");
}

const sentence = (text: string) => `${text[0]?.toUpperCase()}${text.slice(1)}`;

/** What our checks find without knowing the answer, or why there is nothing to check. */
function fillChecks(place: HTMLElement, reading: Reading | null, results: CheckResult[]) {
  const reasons = results.flatMap(({ reason }) => (reason === undefined ? [] : [reason]));
  const found = reading?.failed === undefined ? reasons : [`it ${reading.failed}`];
  place.classList.toggle("found", found.length > 0);
  if (found.length > 0) place.replaceChildren(icon(CROSS), sentence(found.join(", and ")));
  else if (reading === null) place.replaceChildren();
  else
    place.replaceChildren(
      results.some(({ result }) => result === "passed") ? "Nothing odd" : "Nothing to check",
    );
}

/** Where the values that most tools gave stand in the text, for a message without a label. */
function findPlaces(text: string, readings: Reading[]): Gold["spans"] {
  const spans: Gold["spans"] = {};
  const add = (field: Field, start: number, length: number) => {
    if (start < 0 || length === 0) return;
    spans[field] = [...(spans[field] ?? []), { start, end: start + length }];
  };
  for (const { amountPaise, accountTail, counterparty } of readings) {
    if (amountPaise !== null) {
      for (const { 0: number, index } of text.matchAll(/\d[\d,]*(?:\.\d{1,2})?/g))
        if (toPaise(number.replace(/,+$/, "")) === amountPaise)
          add("amountPaise", index, number.replace(/,+$/, "").length);
    }
    const digits = accountDigits(accountTail ?? "");
    if (digits !== "") {
      const at = text.search(new RegExp(String.raw`(?<!\d)${digits}(?!\d)`));
      add("accountTail", at, digits.length);
    }
    const name = counterparty?.trim() ?? "";
    add("counterparty", text.toLowerCase().indexOf(name.toLowerCase()), name.length);
  }
  return spans;
}

/** The text once more, with a mark around each value. */
function markUp(text: string, spans: Gold["spans"]): Node[] {
  const nodes: Node[] = [];
  let end = 0;
  // A label also holds what its message doesn't say, and that has no place.
  for (const mark of marksOf({ spans } as Gold)) {
    nodes.push(element("span", {}, text.slice(end, mark.start)));
    nodes.push(element("mark", { "data-field": mark.field }, text.slice(mark.start, mark.end)));
    end = mark.end;
  }
  // A line break at the very end takes no room without something after it.
  nodes.push(element("span", {}, `${text.slice(end)}\u200b`));
  return nodes;
}

export interface Places {
  mirror: HTMLElement;
  readings: HTMLElement;
  verdict: HTMLElement;
  more: HTMLElement;
  notes: HTMLElement;
}

export function makeView(places: Places, tools: readonly PackedTool[], labels: string) {
  const said = makeCard(places.readings, "The message says", { class: "reading said brief" });
  const cards = tools.map(({ id, label }) =>
    // What stands in brackets is about the version, and the credits have room for that.
    makeCard(places.readings, label.replace(/ \(.*\)$/, ""), { class: "reading", "data-tool": id }),
  );
  const all = inWords(tools.length).toLowerCase();
  let last: Reading[] = [];

  function showTool(card: Card, text: string, reading: Reading, gold: Gold | null): boolean {
    const score = gold === null ? null : scoreMessage(gold, reading);
    const isPayment = gold !== null && gold.direction !== "none";
    for (const field of FIELDS) {
      const offers = reading.offered.includes(field);
      const value = reading.failed === undefined && offers ? shown(field, reading) : null;
      let result = score === null ? undefined : RESULTS[score.fields[field]];
      if (reading.failed !== undefined) result = offers ? NO_ANSWER : RESULTS["not-offered"];
      else if (!offers) result = RESULTS["not-offered"];
      else if (gold !== null && !isPayment && reading.direction === "none" && field !== "direction")
        result = value === null ? undefined : NOT_COUNTED;
      fill(card.cells[field], value, result);
    }
    const right = FIELDS.filter((field) => score?.fields[field] === "right").length;
    card.count.textContent =
      score === null
        ? ""
        : isPayment
          ? score.coreExact
            ? "All right"
            : `${right} of ${FIELDS.length} right`
          : score.coreExact
            ? "Right"
            : "Wrong";
    card.count.classList.toggle("all", score?.coreExact === true);
    // The checks look for a value in the text, so they need the one that the tool got.
    const results = reading.failed === undefined ? runChecks(forTools(text), reading) : [];
    fillChecks(card.checks, reading, results);
    return score?.coreExact === true;
  }

  function showSample({ gold }: Sample, exact: number) {
    said.title.textContent = "The message says";
    const isPayment = gold.direction !== "none";
    const name = gold.counterparty.find((form) => !form.includes("@")) ?? gold.counterparty[0];
    const answer: Reading = {
      direction: gold.direction,
      amountPaise: gold.amountPaise,
      accountTail: gold.accountTail[0] ?? null,
      counterparty: name ?? null,
      offered: [...FIELDS],
    };
    for (const field of FIELDS)
      fill(said.cells[field], shown(field, answer) ?? (isPayment ? "Not given" : null));
    places.verdict.textContent =
      exact === tools.length
        ? `All ${all} read it right.`
        : `${inWords(exact)} of the ${all} read it right.`;
    places.more.textContent = isPayment
      ? "Right means all of it: direction, amount, account and name."
      : "Nothing was paid here, so only the direction counts.";
  }

  function showAgreement(readings: Reading[]) {
    said.title.textContent = "Do they agree?";
    for (const field of FIELDS) fill(said.cells[field], agreementOn(field, readings));
    places.verdict.textContent = "Your own message has no right or wrong here.";
    places.more.textContent =
      "Nobody has checked it. Where the tools agree, they can still all be wrong.";
  }

  function showNothing() {
    said.title.textContent = "The message says";
    for (const card of [said, ...cards]) {
      card.count.textContent = "";
      card.count.classList.remove("all");
      for (const field of FIELDS) fill(card.cells[field], null);
      fillChecks(card.checks, null, []);
    }
    places.verdict.textContent = "No message yet.";
    places.more.textContent = "Paste one above, or pick one of ours.";
  }

  return {
    /** The box is as high as the text in the mirror, so that has to follow at once. The tools take a moment longer. */
    follow(text: string) {
      places.mirror.replaceChildren(...markUp(text, findPlaces(text, last)));
    },
    /** Readings are in the order of the tools. Without a message there are none. */
    show(text: string, sample: Sample | null, readings: Reading[]) {
      last = readings;
      const isEmpty = readings.length === 0;
      const exact = cards.filter((card, at) => {
        const reading = readings[at];
        return reading !== undefined && showTool(card, text, reading, sample?.gold ?? null);
      }).length;
      if (isEmpty) showNothing();
      else if (sample === null) showAgreement(readings);
      else showSample(sample, exact);
      said.checks.textContent = "Made without knowing the answer";
      said.root.classList.toggle("brief", sample !== null || isEmpty);

      const spans = sample?.gold.spans ?? findPlaces(text, readings);
      places.mirror.replaceChildren(...markUp(text, spans));

      const claims = [sample?.gold, ...readings].some((one) => one?.direction === "credit");
      const notes = [
        ...(sample === null || isEmpty ? [] : [`This message is invented. ${labels}`]),
        ...(claims
          ? [
              "“Claims money in”: a fake alert reads like a real one. Only your account shows whether money came.",
            ]
          : []),
      ];
      places.notes.replaceChildren(...notes.map((note) => element("li", {}, note)));
    },
  };
}

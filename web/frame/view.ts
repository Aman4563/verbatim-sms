/** Draws the readings side by side: a card for each tool, or a column where there is room. */
import { marksOf } from "../../src/check/words.ts";
import { accountDigits, toPaise } from "../../src/core/normalise.ts";
import { type FieldResult, scoreMessage } from "../../src/core/score.ts";
import { FIELDS, type Field, type Gold, type Reading } from "../../src/core/types.ts";
import { agreementOn } from "./agree.ts";
import { element, icon } from "./dom.ts";
import { notesOn } from "./notes.ts";
import { forTools } from "./password.ts";
import { FIELD_NAMES, shown } from "./words.ts";
import type { Answer, PackedTool } from "./workers.ts";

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
/** Each has a sign and a word, because a colour alone says nothing to many people. */
interface Result {
  mark: string;
  word: string;
  sign?: string;
}

const RESULTS: Record<FieldResult, Result> = {
  right: { mark: "right", word: "Right", sign: "M2.5 8.5l3.5 3.5 7.5-8" },
  wrong: { mark: "wrong", word: "Wrong", sign: CROSS },
  // The message has no such value, so any answer is wrong.
  invented: { mark: "wrong", word: "Wrong", sign: CROSS },
  missing: { mark: "missed", word: "Missed", sign: "M8 3.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z" },
  "not-offered": { mark: "none", word: "Never gives one" },
};
const NO_ANSWER = { mark: "wrong", word: "No answer", sign: CROSS };
/** If nothing was paid, only the direction counts. */
const NOT_COUNTED = { mark: "none", word: "Not counted" };

const COUNTS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];
const inWords = (count: number) => COUNTS[count] ?? String(count);

interface Cell {
  root: HTMLElement;
  value: HTMLElement;
  /** What our checks find odd about the value. */
  note: HTMLElement;
  mark: HTMLElement;
}

interface Card {
  root: HTMLElement;
  title: HTMLElement;
  /** How much of it is right, or why the tool gave no answer. */
  count: HTMLElement;
  cells: Record<Field, Cell>;
  /** Stands in the place of the fields if the tool refused the sender. */
  refusal: HTMLElement;
}

function makeCell(field: Field): Cell {
  const value = element("span", { class: "value" });
  const note = element("span", { class: "note" });
  const mark = element("span", { class: "mark" });
  const root = element(
    "div",
    { class: "cell", "data-field": field },
    element("dt", {}, FIELD_NAMES[field]),
    element("dd", {}, value, note),
    element("dd", {}, mark),
  );
  return { root, value, note, mark };
}

function makeCard(place: HTMLElement, title: string, attributes: Record<string, string>): Card {
  const heading = element("h3", {}, title);
  const count = element("p", { class: "count" });
  const cells = Object.fromEntries(FIELDS.map((field) => [field, makeCell(field)])) as Record<
    Field,
    Cell
  >;
  const refusal = element("dd", {});
  const list = element(
    "dl",
    {},
    ...FIELDS.map((field) => cells[field].root),
    element("div", { class: "cell refusal" }, element("dt", {}, "Sender"), refusal),
  );
  const root = element("section", attributes, element("header", {}, heading, count), list);
  place.append(root);
  return { root, title: heading, count, cells, refusal };
}

function fill(cell: Cell, value: string | null, result?: Result, note = "") {
  // A tool that never gives a value didn't find nothing. It doesn't look.
  cell.value.textContent = value ?? (result === RESULTS["not-offered"] ? "" : "nothing");
  cell.value.classList.toggle("nothing", value === null);
  cell.note.textContent = note;
  cell.root.dataset.mark = result?.mark ?? "";
  const sign = result?.sign === undefined ? [] : [icon(result.sign)];
  cell.mark.replaceChildren(...sign, result?.word ?? "");
}

const sentence = (text: string) => `${text[0]?.toUpperCase()}${text.slice(1)}`;

/** Where the values that the tools gave stand in the text, for a message without a label. */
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
  let last: Answer[] = [];

  function showCount({ count }: Card, text: string, isExact: boolean) {
    count.textContent = text;
    count.classList.toggle("all", isExact);
  }

  /** A tool that read nothing has missed nothing either. But if nothing was paid, its "no payment" is right. */
  function showRefusal(card: Card, reading: Answer, gold: Gold | null): boolean {
    const isExact = gold !== null && scoreMessage(gold, reading).coreExact;
    for (const field of FIELDS) fill(card.cells[field], "");
    if (isExact) fill(card.cells.direction, shown("direction", reading), RESULTS.right);
    // Some also refuse a phone number, or a bank that they know if it only advertises.
    card.refusal.textContent =
      gold === null ? "Reads nothing from this sender" : "Doesn't know this bank";
    showCount(card, isExact ? "Right" : "", isExact);
    return isExact;
  }

  function showTool(card: Card, text: string, reading: Answer, gold: Gold | null): boolean {
    const isRefused = reading.refused === true;
    card.root.classList.toggle("refused", isRefused);
    if (isRefused) return showRefusal(card, reading, gold);
    const score = gold === null ? null : scoreMessage(gold, reading);
    const isPayment = gold !== null && gold.direction !== "none";
    // The checks look for a value in the text, so they need the one that the tool got.
    const notes = notesOn(forTools(text), reading);
    for (const field of FIELDS) {
      const offers = reading.offered.includes(field);
      const value = reading.failed === undefined && offers ? shown(field, reading) : null;
      let result: Result | undefined;
      if (!offers) result = RESULTS["not-offered"];
      else if (reading.failed !== undefined) result = NO_ANSWER;
      else if (score !== null && (isPayment || field === "direction"))
        result = RESULTS[score.fields[field]];
      else if (score !== null && value !== null) result = NOT_COUNTED;
      fill(card.cells[field], value, result, notes[field]);
    }
    const isExact = score?.coreExact === true;
    const right = FIELDS.filter((field) => score?.fields[field] === "right").length;
    const count = isPayment ? `${right} of ${FIELDS.length} right` : "Wrong";
    const all = isPayment ? "All right" : "Right";
    if (reading.failed !== undefined) showCount(card, sentence(reading.failed), false);
    else showCount(card, score === null ? "" : isExact ? all : count, isExact);
    return isExact;
  }

  function showSample({ gold }: Sample, exact: number, refused: number) {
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
      if (isPayment || field === "direction")
        fill(said.cells[field], shown(field, answer) ?? "Not given");
      else fill(said.cells[field], "", NOT_COUNTED);
    places.verdict.textContent =
      exact === tools.length
        ? `All ${all} got it right.`
        : `${inWords(exact)} of the ${all} got it right.`;
    places.more.textContent = [
      ...(refused === 0
        ? []
        : [`${inWords(refused)} ${refused === 1 ? "doesn't" : "don't"} know this bank.`]),
      isPayment
        ? "Right means all of it: direction, amount, account and name."
        : "Nothing was paid here, so only the direction counts.",
    ].join(" ");
  }

  function showAgreement(readings: Answer[]) {
    said.title.textContent = "Do they agree?";
    const asked = readings.filter(({ refused }) => refused !== true);
    for (const field of FIELDS) fill(said.cells[field], agreementOn(field, asked));
    places.verdict.textContent = "Your own message has no right or wrong here.";
    const refused = readings.length - asked.length;
    places.more.textContent = [
      ...(refused === 0
        ? []
        : [
            refused === 1
              ? "One refuses this sender. Without one it tries too."
              : `${inWords(refused)} refuse this sender. Without one they try too.`,
          ]),
      "Nobody has checked it. Where the tools agree, they can still all be wrong.",
    ].join(" ");
  }

  function showNothing() {
    said.title.textContent = "The message says";
    for (const card of [said, ...cards]) {
      showCount(card, "", false);
      card.root.classList.remove("refused");
      for (const field of FIELDS) fill(card.cells[field], "");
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
    show(text: string, sample: Sample | null, readings: Answer[]) {
      last = readings;
      const isEmpty = readings.length === 0;
      const exact = cards.filter((card, at) => {
        const reading = readings[at];
        return reading !== undefined && showTool(card, text, reading, sample?.gold ?? null);
      }).length;
      if (isEmpty) showNothing();
      else if (sample === null) showAgreement(readings);
      else showSample(sample, exact, readings.filter(({ refused }) => refused).length);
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

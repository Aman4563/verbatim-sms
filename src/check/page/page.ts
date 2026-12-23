/** The page. It shows what the server says, and sends one key at a time back. */
import type { Direction, Lang, Span } from "../../core/types.ts";
import type { Draft, ItemView, Mark, Part, PartStatus, Preview, View, Words } from "../types.ts";

type Child = Node | string | null;
type FieldName = "direction" | "amount" | "accounts" | "names";

const app = document.querySelector("#app") as HTMLElement;
const status = document.querySelector("#status") as HTMLElement;

/** Text goes in as text, so nothing in a message can become part of the page. */
function make(tag: string, props: Record<string, unknown> = {}, ...children: Child[]): HTMLElement {
  const element = Object.assign(document.createElement(tag), props);
  element.append(...children.filter((child) => child !== null));
  return element;
}

let view: View;
let screen: "start" | "read" | "edit" | "block" | "done" = "start";
let busy = false;
/** What the last request has to say, although it worked. */
let notice = "";
let senderShown = false;

/** What is being edited. `entry` counts the accounts or names of the field; one past the last is new. */
let draft: Draft;
let field: FieldName = "direction";
let entry = 0;
let words: Words;
let problem = "";
/** The label has a warning on the screen, so the next Enter means it. */
let sure = false;

/** When the screen came up, and how long it was in front. */
let shownAt = 0;
let spent = 0;
let resumedAt = 0;

/** Nobody can read a message in this time, so a key pressed so soon was meant for the one before. */
const TOO_SOON = 350;

function restartClock() {
  shownAt = performance.now();
  resumedAt = shownAt;
  spent = 0;
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) spent += performance.now() - resumedAt;
  resumedAt = performance.now();
});
const seconds = () => (spent + performance.now() - resumedAt) / 1000;

const key = (name: string) => make("kbd", {}, name);
function button(name: string, label: string, action: () => void, options = {}): HTMLElement {
  return make(
    "button",
    {
      type: "button",
      // A button that keeps the focus would also get the next Enter.
      onclick: (event: MouseEvent) => {
        (event.currentTarget as HTMLElement).blur();
        action();
      },
      ...options,
    },
    label,
    key(name),
  );
}

/** Cut the text where anything begins or ends, and let `style` say how each piece looks. */
function pieces(
  text: string,
  spans: Span[],
  style: (piece: Span) => Record<string, unknown>,
): HTMLElement[] {
  const cuts = new Set([0, text.length, ...spans.flatMap(({ start, end }) => [start, end])]);
  const order = [...cuts].sort((a, b) => a - b);
  return order.slice(1).map((end, i) => {
    const start = order[i] ?? 0;
    return make("span", style({ start, end }), text.slice(start, end));
  });
}
const inside = (outer: Span, { start, end }: Span) => outer.start <= start && outer.end >= end;

function messageText(text: string, lang: Lang, marks: Mark[], changed: Span[] | null): HTMLElement {
  // Each mark stays in one piece, so that its background has no gaps.
  const whole = (at: number) => !marks.some(({ start, end }) => start < at && at < end);
  const edges = (changed ?? []).flatMap(({ start, end }) => [start, end]).filter(whole);
  const spans = [...marks, ...edges.map((at) => ({ start: at, end: at }))];
  return make(
    "p",
    { className: "text", lang: lang === "hi" ? "hi" : "en" },
    ...pieces(text, spans, (piece) => {
      const mark = marks.find((outer) => inside(outer, piece));
      const same = changed !== null && !changed.some((outer) => inside(outer, piece));
      return { className: mark?.field ?? (same ? "same" : "") };
    }),
  );
}

const sentence = (parts: Part[]) =>
  parts.map(({ text, field: name }) => make("span", { className: name ?? "" }, text));

function labelWords({ parts, also, note }: Words): HTMLElement[] {
  return [
    make("p", { className: "said" }, ...sentence(parts)),
    ...(note === null ? [] : [make("p", { className: "small" }, note)]),
    ...(also.length === 0
      ? []
      : [make("p", { className: "small" }, `Also right: ${also.join(", ")}`)]),
  ];
}

function top({ title, place, size }: ItemView): HTMLElement {
  return make(
    "header",
    {},
    make(
      "div",
      { className: "top" },
      make("span", {}, title),
      make("span", {}, `${place} of ${size}`),
    ),
    make("progress", { max: size, value: place - 1, ariaLabel: "Progress in this block" }),
  );
}

/** Only on a message that is asked again, about the answer from the first round. */
function beforeNote({ before }: ItemView): HTMLElement | null {
  if (before === null) return null;
  const says =
    before === "fixed"
      ? "You fixed this label the first time. This is your fix, and Enter keeps it."
      : "You were unsure about this one the first time. U keeps it that way, and Enter says the label is right.";
  return make("p", { className: "small before" }, says);
}

const messageBox = (item: ItemView, text: HTMLElement) =>
  make(
    "section",
    { className: "message", ariaLabel: "Message" },
    senderShown ? make("p", { className: "sender" }, `From ${item.sender}`) : null,
    text,
  );

function readScreen(item: ItemView): HTMLElement {
  return make(
    "main",
    { className: "read" },
    top(item),
    messageBox(item, messageText(item.text, item.lang, item.marks, item.changed)),
    make(
      "section",
      { className: "label", ariaLabel: "Label" },
      ...labelWords(item),
      beforeNote(item),
    ),
    make(
      "div",
      { className: "keys" },
      button("Enter", "Right", () => answer("right"), { className: "main" }),
      button("E", "Fix", startEdit),
      button("U", "Unsure", () => answer("unsure")),
      button("Z", "Undo", undo, { disabled: !view.canUndo, className: "end" }),
      button("S", "Sender", toggleSender),
    ),
  );
}

/** The accounts or names of the draft, or its amount as a list of one. */
function entriesOf(name: FieldName): Span[] {
  if (name === "amount") return draft.amount === null ? [] : [draft.amount];
  return name === "direction" ? [] : draft[name];
}
function choicesOf(item: ItemView, name: FieldName): Span[] {
  if (name === "direction") return [];
  return name === "names" ? item.choices.words : item.choices[name];
}

const DIRECTIONS: [Direction, string][] = [
  ["debit", "Money left"],
  ["credit", "Money arrived"],
  ["none", "Not a payment"],
];
const FIELDS: { name: FieldName; key: string; label: string }[] = [
  { name: "direction", key: "D", label: "Direction" },
  { name: "amount", key: "A", label: "Amount" },
  { name: "accounts", key: "C", label: "Account" },
  { name: "names", key: "N", label: "Name" },
];

function fieldRow(item: ItemView, { name, key: letter, label }: (typeof FIELDS)[number]) {
  const active = field === name;
  const entries = entriesOf(name);
  const values =
    name === "direction"
      ? DIRECTIONS.map(([direction, says], i) =>
          make(
            "span",
            {
              className: draft.direction === direction ? "on" : "none",
              onclick: () => setDirection(direction),
            },
            key(String(i + 1)),
            ` ${says}`,
          ),
        )
      : entries.map(({ start, end }, i) =>
          make(
            "span",
            { className: active && i === entry ? "on" : "" },
            item.text.slice(start, end),
          ),
        );
  if (name !== "direction" && (entries.length === 0 || (active && entry === entries.length))) {
    values.push(make("span", { className: "none" }, active ? "Pick it in the message" : "None"));
  }
  const off = name !== "direction" && draft.direction === "none";
  return make(
    "div",
    {
      className: `field${active ? " active" : ""}${off ? " off" : ""}`,
      onclick: () => {
        if (field !== name) pickField(name);
      },
    },
    key(letter),
    make("span", { className: "name" }, label),
    make("span", { className: "values" }, ...values),
  );
}

function editText(item: ItemView): HTMLElement {
  const picked = entriesOf(field)[entry];
  const choices = choicesOf(item, field);
  const marks: Mark[] = [
    ...(draft.amount === null ? [] : [{ ...draft.amount, field: "amountPaise" as const }]),
    ...draft.accounts.map((span) => ({ ...span, field: "accountTail" as const })),
    ...draft.names.map((span) => ({ ...span, field: "counterparty" as const })),
  ];
  const isPicked = (span: Span) => span.start === picked?.start && span.end === picked.end;
  const clear = (span: Span) =>
    picked === undefined || span.end <= picked.start || span.start >= picked.end;
  // What is being picked is always visible, even if it lies inside another value.
  const shown = draft.direction === "none" ? [] : marks.filter((m) => isPicked(m) || clear(m));
  /** All pieces of one mark stand in one element, so that its frame has no gaps. */
  const text = make("p", { className: "text", lang: item.lang === "hi" ? "hi" : "en" });
  let end = 0;
  const plain = (until: number) => {
    const spans = choices
      .filter((c) => c.start >= end && c.end <= until)
      .map(({ start, end: stop }) => ({ start: start - end, end: stop - end }));
    const from = end;
    text.append(
      ...pieces(item.text.slice(end, until), spans, (piece) => {
        const choice = spans.find((outer) => inside(outer, piece));
        if (choice === undefined) return {};
        const place = { start: choice.start + from, end: choice.end + from };
        return {
          className: "choice",
          onclick: (event: MouseEvent) => pickPlace(place, event.shiftKey),
        };
      }),
    );
  };
  for (const mark of shown.sort((a, b) => a.start - b.start)) {
    if (mark.start < end) continue;
    plain(mark.start);
    const className = `${mark.field}${isPicked(mark) ? " picked" : ""}`;
    text.append(make("span", { className }, item.text.slice(mark.start, mark.end)));
    end = mark.end;
  }
  plain(item.text.length);
  return text;
}

function editScreen(item: ItemView): HTMLElement {
  return make(
    "main",
    { className: "edit" },
    top(item),
    messageBox(item, editText(item)),
    make(
      "section",
      { className: "label", ariaLabel: "Label" },
      make("p", { className: "said" }, ...sentence(words.parts)),
      make("div", { className: "fields" }, ...FIELDS.map((row) => fieldRow(item, row))),
      problem === "" ? null : make("p", { className: "problem", role: "alert" }, problem),
    ),
    make(
      "p",
      { className: "small" },
      key("← →"),
      " choose in the message  ",
      ...(field === "names" ? [key("Shift ← →"), " fewer or more words  "] : []),
      ...(field === "names" || field === "accounts" ? [key("+"), " another one  "] : []),
      ...(field === "direction" ? [] : [key("⌫"), " remove"]),
    ),
    make(
      "div",
      { className: "keys" },
      button("Enter", "Save the fix", () => answer("fixed"), { className: "main" }),
      button("Esc", "Cancel", stopEdit),
    ),
  );
}

const entryOf = (term: Child, ...detail: Child[]) => [
  make("dt", {}, term),
  make("dd", {}, ...detail),
];
const screensLeft = () => view.total - view.done;
const minutes = (count: number) => (count === 1 ? "1 minute" : `${count} minutes`);

function startScreen(): HTMLElement {
  const begun = view.done > 0;
  const left = view.minutesLeft === null ? "" : `, about ${minutes(view.minutesLeft)} at your pace`;
  return make(
    "main",
    { className: "sheet" },
    make("h1", {}, begun ? "Welcome back" : "Is each label right?"),
    make(
      "p",
      {},
      begun
        ? `${view.done} of ${view.total} done. ${screensLeft()} left${left}.`
        : `You see one invented bank message at a time, and what its label says. There are ${view.total}, in blocks of 25.`,
    ),
    make("p", {}, "Every answer is saved at once, so you can close this page whenever you like."),
    make(
      "p",
      {},
      "A few labels are wrong on purpose. They show how closely the labels were read, and that share is published beside the scores. Those messages are extra ones and never count as data. After each block you see any that you missed.",
    ),
    make(
      "dl",
      { className: "list" },
      ...entryOf(key("Enter"), "The label is right"),
      ...entryOf(key("E"), "Fix the label"),
      ...entryOf(key("U"), "Unsure. The message is then left out"),
      ...entryOf(key("Z"), "Undo the last answer"),
      ...entryOf(key("S"), "Show or hide the sender"),
    ),
    make(
      "p",
      { className: "small" },
      "Messages with the same wording follow each other. Grey words are the same as in the message before.",
    ),
    make(
      "div",
      { className: "keys" },
      button("Enter", begun ? "Go on" : "Start", next, { className: "main" }),
    ),
  );
}

function plantedLine({ planted, caught }: { planted: number; caught: number }): string {
  if (planted === 0) return "No label in this block was wrong on purpose.";
  const count = planted === 1 ? "One label" : `${planted} labels`;
  const was = planted === 1 ? "was" : "were";
  if (caught === planted) {
    return `${count} in this block ${was} wrong on purpose, and you caught ${planted === 1 ? "it" : "them all"}.`;
  }
  const missed = planted === 1 ? "it" : caught === 0 ? "them all" : `${planted - caught} of them`;
  return `${count} in this block ${was} wrong on purpose. You missed ${missed}.`;
}

const weak = (planted: number) =>
  `Only ${planted} ${planted === 1 ? "mistake was" : "mistakes were"} planted here, so this is a weak test.`;

const WHY = {
  caught:
    "fewer than 80% of the planted mistakes were caught, in the first round and in the repeat",
  dropped:
    "more than 5% of the messages were left out as unsure, which means that the wording needs work",
};
function shortOf({ name, short, isWeak, seededTotal }: PartStatus): string {
  const why = short.map((reason) => WHY[reason]).join(", and ");
  return `${name}: ${why}. So these labels don't count as checked.${isWeak ? ` ${weak(seededTotal)}` : ""}`;
}

function blockScreen(): HTMLElement {
  const { summary, again } = view;
  if (summary === null) return startScreen();
  const pace =
    view.minutesLeft === null || view.item === null
      ? ""
      : ` About ${minutes(view.minutesLeft)} left at your pace.`;
  return make(
    "main",
    { className: "sheet" },
    make("h1", {}, `${summary.title} is done`),
    make("p", {}, `${view.done} of ${view.total} done.${pace}`),
    make("p", {}, plantedLine(summary)),
    ...summary.missed.map((missed) =>
      make(
        "section",
        { className: "missed" },
        messageText(missed.text, missed.lang, missed.marks, null),
        make(
          "dl",
          { className: "list" },
          ...entryOf("It said", missed.said.parts.map(({ text }) => text).join("")),
          ...entryOf(
            "Right is",
            make(
              "span",
              { className: "right" },
              missed.right.parts.map(({ text }) => text).join(""),
            ),
          ),
          ...entryOf("Why", missed.why),
        ),
      ),
    ),
    again === null
      ? null
      : make(
          "p",
          {},
          `You caught ${again.caught} of ${again.planted} so far, and at least 80% are needed.${again.isWeak ? ` ${weak(again.planted)}` : ""} So the blocks where you missed one come again, once, with other mistakes. That is ${again.screens} messages. Your fixes and unsure answers are kept, and you see them there.`,
        ),
    view.fellShort === null
      ? null
      : make("p", {}, `${shortOf(view.fellShort)} Nothing is asked a third time.`),
    make(
      "div",
      { className: "keys" },
      button("Enter", view.item === null ? "See the result" : "Next block", next, {
        className: "main",
      }),
      button("Z", "Undo", undo, { disabled: !view.canUndo }),
    ),
    view.item === null ? null : make("p", { className: "small" }, "This is a good place to stop."),
  );
}

function caughtIn({ name, seededCaught, seededTotal, caughtByUnsure, repeat, isWeak }: PartStatus) {
  const says = [
    `${name}${repeat === null ? "" : ", in the first round"}`,
    ...(caughtByUnsure === 0 ? [] : [`${caughtByUnsure} of them by "unsure"`]),
  ].join(", ");
  return [
    ...entryOf(
      `${seededCaught} of ${seededTotal}`,
      `${says}.${isWeak ? ` ${weak(seededTotal)}` : ""}`,
    ),
    ...(repeat === null
      ? []
      : entryOf(`${repeat.caught} of ${repeat.total}`, `${name}, in the repeat`)),
  ];
}

function doneScreen(): HTMLElement {
  const { finished } = view;
  if (finished === null) return startScreen();
  return make(
    "main",
    { className: "sheet" },
    make(
      "h1",
      {},
      finished.isChecked ? "All done" : "The check is finished, but it didn't reach the bar",
    ),
    ...finished.parts
      .filter(({ short }) => short.length > 0)
      .map((part) => make("p", {}, shortOf(part))),
    make(
      "dl",
      { className: "list" },
      ...entryOf(String(finished.right), "labels were right"),
      ...entryOf(String(finished.corrected), "were fixed"),
      ...entryOf(String(finished.dropped), "were unsure and are left out"),
    ),
    make("p", {}, "Planted mistakes that were caught:"),
    make("dl", { className: "list" }, ...finished.parts.flatMap(caughtIn)),
    make(
      "p",
      {},
      `Your answers are saved in ${view.file}${finished.isChecked ? "" : ", and none of them is lost"}. You can close this page.`,
    ),
  );
}

function draw() {
  const { item } = view;
  let page: HTMLElement;
  if (screen === "read" && item !== null) page = readScreen(item);
  else if (screen === "edit" && item !== null) page = editScreen(item);
  else if (screen === "block") page = blockScreen();
  else if (screen === "done") page = doneScreen();
  else page = startScreen();
  app.replaceChildren(page);
}

function show(next: typeof screen) {
  screen = next;
  senderShown = false;
  problem = "";
  restartClock();
  draw();
  scrollTo(0, 0);
}

/** From the start page or the end of a block to what comes after it. */
function next() {
  show(view.item === null ? "done" : "read");
}

async function ask(path: string, body?: object): Promise<{ ok: boolean; body: unknown }> {
  const response = await fetch(
    path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
  );
  if (response.status >= 500)
    throw new Error(((await response.json()) as { problem: string }).problem);
  return { ok: response.ok, body: await response.json() };
}

/** One request at a time. If one fails, the screen stays as it is and the same key tries again. */
async function sending(work: () => Promise<void>) {
  if (busy) return;
  busy = true;
  try {
    notice = "";
    await work();
    status.textContent = notice;
  } catch (error) {
    const stopped = error instanceof TypeError;
    status.textContent = stopped
      ? "This may not be saved: the program has stopped. Earlier answers are safe. Start it again with npm run check, and use the page that opens."
      : `Not saved: ${(error as Error).message}`;
  } finally {
    busy = false;
  }
}

interface Refused {
  problem?: string;
  warning?: string;
  outdated?: true;
  view: View;
}

const place = () => (view.summary !== null ? "block" : view.item === null ? "done" : "read");

/** Another tab, or a reply that never came, has moved on from what this page shows. */
function catchUp(now: View) {
  view = now;
  show(place());
  notice = "This page was out of date, so that key did nothing. It now shows where you are.";
}

const answer = (verdict: "right" | "fixed" | "unsure") =>
  sending(async () => {
    const { item } = view;
    if (item === null) return;
    const reply = await ask("/answer", {
      version: view.version,
      key: item.key,
      verdict,
      seconds: seconds(),
      ...(verdict === "fixed" ? { draft, sure } : {}),
    });
    if (reply.ok) view = reply.body as View;
    else {
      const refused = reply.body as Refused;
      if (refused.outdated) {
        catchUp(refused.view);
        return;
      }
      view = refused.view;
      if (view.item?.key === item.key) {
        problem = refused.warning ?? refused.problem ?? "";
        sure = refused.warning !== undefined;
        draw();
        return;
      }
    }
    show(place());
  });

const undo = () =>
  sending(async () => {
    if (!view.canUndo) return;
    const reply = await ask("/undo", { version: view.version });
    if (!reply.ok) catchUp((reply.body as Refused).view);
    else {
      view = reply.body as View;
      show("read");
    }
  });

function toggleSender() {
  senderShown = !senderShown;
  draw();
}

function startEdit() {
  if (view.item === null) return;
  draft = structuredClone(view.item.draft);
  words = view.item;
  field = "direction";
  entry = 0;
  screen = "edit";
  // A value that isn't at its place in the message is not in the draft, so the sentence may change.
  void changed();
}

function stopEdit() {
  screen = "read";
  problem = "";
  draw();
}

let previews = 0;
/** Show the change at once, and the new sentence when the server has read it. */
async function changed() {
  problem = "";
  sure = false;
  draw();
  previews += 1;
  const own = previews;
  const reply = await ask("/preview", { key: view.item?.key, draft }).catch(() => null);
  if (reply?.ok && own === previews && screen === "edit") {
    words = reply.body as Preview;
    draw();
  }
}

function setDirection(direction: Direction) {
  draft.direction = direction;
  field = "direction";
  entry = 0;
  void changed();
}

/** The same key again goes to the next account or name. */
function pickField(name: FieldName) {
  if (name !== "direction" && draft.direction === "none") {
    problem = "Say first whether money left (1) or arrived (2).";
    draw();
    return;
  }
  const count = entriesOf(name).length;
  entry = field === name && count > 0 ? (entry + 1) % count : 0;
  field = name;
  problem = "";
  draw();
}

function setEntry(place: Span) {
  if (field === "amount") draft.amount = place;
  else if (field !== "direction") draft[field][entry] = place;
  void changed();
}

function pickPlace(place: Span, extend: boolean) {
  const now = entriesOf(field)[entry];
  if (extend && field === "names" && now !== undefined) {
    setEntry({ start: Math.min(now.start, place.start), end: Math.max(now.end, place.end) });
  } else setEntry(place);
}

function move(item: ItemView, step: 1 | -1, resize: boolean) {
  if (field === "direction") {
    const at = DIRECTIONS.findIndex(([direction]) => direction === draft.direction);
    const [direction] = DIRECTIONS[(at + step + 3) % 3] ?? ["none"];
    return setDirection(direction as Direction);
  }
  const now = entriesOf(field)[entry];
  const others = entriesOf(field).filter((_, i) => i !== entry);
  const choices = choicesOf(item, field).filter(
    (c) => !others.some((other) => c.start < other.end && c.end > other.start),
  );
  if (now === undefined) {
    const first = step === 1 ? choices[0] : choices.at(-1);
    if (first !== undefined) setEntry(first);
    return;
  }
  if (resize && field === "names") {
    const end =
      step === 1
        ? choices.find((c) => c.end > now.end)?.end
        : choices.findLast((c) => c.end < now.end && c.end > now.start)?.end;
    const free = !others.some((other) => now.start < other.end && (end ?? 0) > other.start);
    if (end !== undefined && free) setEntry({ start: now.start, end });
    return;
  }
  const place =
    step === 1
      ? choices.find((c) => c.start >= now.end)
      : choices.findLast((c) => c.end <= now.start);
  if (place !== undefined) setEntry(place);
}

function removeEntry() {
  if (field === "amount") draft.amount = null;
  else if (field !== "direction") draft[field].splice(entry, 1);
  entry = 0;
  void changed();
}

/** The key as on an English keyboard. One set to Hindi sends other letters from the same keys. */
function nameOf({ key: name, code }: KeyboardEvent): string {
  if (/^[ -~]+$/.test(name) && !["Process", "Unidentified", "Dead"].includes(name)) return name;
  return code === "Equal" ? "=" : code.replace(/^(?:Key|Digit)/, "");
}

function editKey(item: ItemView, event: KeyboardEvent): boolean {
  const name = nameOf(event);
  const row = FIELDS.find(({ key: letter }) => letter === name.toUpperCase());
  const direction = DIRECTIONS[Number(name) - 1];
  if (name === "Enter") {
    if (!event.repeat) void answer("fixed");
  } else if (name === "Escape") stopEdit();
  else if (row !== undefined) pickField(row.name);
  else if (direction !== undefined) setDirection(direction[0]);
  else if (name === "ArrowRight") move(item, 1, event.shiftKey);
  else if (name === "ArrowLeft") move(item, -1, event.shiftKey);
  else if (name === "ArrowDown" || name === "ArrowUp") {
    const at = FIELDS.findIndex((item) => item.name === field) + (name === "ArrowDown" ? 1 : -1);
    const next = FIELDS[at];
    if (next !== undefined) pickField(next.name);
  } else if (name === "Backspace" || name === "Delete") removeEntry();
  else if (name === "+" || name === "=") {
    if (field === "names" || field === "accounts") entry = entriesOf(field).length;
    draw();
  } else return false;
  return true;
}

document.addEventListener("keydown", (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || view === undefined) return;
  const { item } = view;
  if (event.key === "Enter" && event.target instanceof HTMLButtonElement) {
    // The browser presses the button that has the focus, which can be another than the main one.
    if (event.repeat) event.preventDefault();
    return;
  }
  if (screen === "edit" && item !== null) {
    if (editKey(item, event)) event.preventDefault();
    return;
  }
  const actions: Record<string, () => unknown> = {
    start: { ENTER: next },
    block: { ENTER: next, Z: undo },
    done: { Z: undo },
    read: {
      ENTER: () => answer("right"),
      E: startEdit,
      U: () => answer("unsure"),
      Z: undo,
      S: toggleSender,
    },
    edit: {},
  }[screen];
  const action = actions[nameOf(event).toUpperCase()];
  if (action === undefined) return;
  event.preventDefault();
  // A key that is held down must not answer one message after another.
  if (event.repeat || performance.now() - shownAt < TOO_SOON) return;
  action();
});

void sending(async () => {
  view = (await ask("/state")).body as View;
  show(view.summary === null && view.item !== null ? "start" : place());
});

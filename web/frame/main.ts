/** What runs in the locked frame: it takes a message and shows what each tool makes of it. */
import labels from "virtual:labels";
import samples from "virtual:samples";
import tools from "virtual:tools";
import { CLOSED_SINCE, versionOf } from "../chromium.ts";
import { element } from "./dom.ts";
import { hasHeaders, missingLock, switchOff } from "./lock.ts";
import { cut, LONGEST, showsTwoPayments } from "./message.ts";
import { forTools, HIDDEN, hideCode, hideInSender, senderForTools } from "./password.ts";
import { makeView, type Sample } from "./view.ts";
import { openTool } from "./workers.ts";

/** A little longer than the animation in frame.css. */
const PLAY_MS = 650;

const find = <Kind extends HTMLElement>(selector: string) =>
  document.querySelector(selector) as Kind;
const notLocked = find("#not-locked");
const box = find<HTMLTextAreaElement>("#text");
const sender = find<HTMLInputElement>("#sender");
const notices = find(".notices");
const buttons = find(".samples");
const answers = find(".answers");

// The lock takes `navigator` away as well, so this is asked before.
const chromium = versionOf(navigator.userAgent);

/** All that the outer page ever hears from here. */
const say = (word: "ready" | number) => parent.postMessage(word, "*");

/** Before a message can be typed and before any code of a tool runs. */
function lock(): string | null {
  const open = SWITCH_OFF ? switchOff() : [];
  if (open.length > 0) return `this browser keeps ${open.join(", ")}`;
  return SELF_CHECK ? missingLock() : null;
}

/** No page can close all ways out by itself. The host has to help, and Chromium has to be new enough for it. */
async function warnOfGap() {
  const isSent = !SELF_CHECK || (await hasHeaders());
  if (isSent && (chromium === null || chromium >= CLOSED_SINCE)) return;
  find("#no-gap").hidden = true;
  find("#gap").hidden = false;
  // A newer browser would help nobody who got the page without its headers.
  find(isSent ? "#gap-headers" : "#gap-old").remove();
}

/** The text as it stands in the box, with no password in it. */
const shownText = (text: string) => hideCode(cut(text));

async function main() {
  const problem = lock();
  if (problem !== null) {
    notLocked.classList.add("now");
    notLocked.textContent = `This part isn't locked, so it takes no message: ${problem}.`;
    return;
  }
  await warnOfGap();
  const opened = tools.map((tool) => openTool(tool));
  const view = makeView(
    {
      mirror: find(".mirror"),
      readings: find(".readings"),
      verdict: find("#verdict"),
      more: find("#verdict-more"),
      notes: find(".notes"),
    },
    tools,
    labels,
  );

  /** The newest text that waits to be read. While the tools are busy, only this one counts. */
  let next: { text: string; sender: string | null; play: boolean } | null = null;
  let isReading = false;

  let playing: ReturnType<typeof setTimeout> | undefined;
  /** Nothing of the animation is left behind when it is over. */
  function stopPlaying() {
    clearTimeout(playing);
    document.body.classList.remove("play");
  }

  const sampleOf = (text: string): Sample | null =>
    samples.find((sample) => shownText(sample.text) === text) ?? null;

  function show(text: string, readings: Parameters<typeof view.show>[2], play: boolean) {
    const sample = sampleOf(text);
    stopPlaying();
    view.show(text, sample, readings);
    for (const button of buttons.querySelectorAll("button"))
      button.setAttribute("aria-pressed", String(button.dataset.id === sample?.id));
    box.lang = /\p{Script=Devanagari}/u.test(text) ? "hi" : "en";
    if (play) {
      // Reading a size makes the browser see that the class was gone, so that the animation starts again.
      void document.body.offsetWidth;
      document.body.classList.add("play");
      playing = setTimeout(stopPlaying, PLAY_MS);
    }
  }

  async function read(play: boolean) {
    next = { text: box.value, sender: senderForTools(sender.value), play };
    answers.ariaBusy = "true";
    if (isReading) return;
    isReading = true;
    while (next !== null) {
      const now: NonNullable<typeof next> = next;
      next = null;
      if (now.text.trim() === "") {
        show(now.text, [], false);
        continue;
      }
      const input = { text: forTools(now.text), sender: now.sender };
      const readings = await Promise.all(opened.map((tool) => tool.read(input)));
      if (next === null) show(now.text, readings, now.play);
    }
    isReading = false;
    answers.ariaBusy = "false";
  }

  function replace(field: HTMLTextAreaElement | HTMLInputElement, text: string) {
    const { value, selectionStart, selectionEnd } = field;
    if (text === value) return;
    field.value = text;
    // Some browsers move to the field if this is done from elsewhere, and a phone would open its keyboard.
    if (document.activeElement === field) field.setSelectionRange(selectionStart, selectionEnd);
  }

  /** Before a text is drawn for the first time, a password in it is hidden and what is too long is cut. */
  function clean() {
    const { value } = box;
    const text = shownText(value);
    replace(box, text);
    replace(sender, hideInSender(sender.value));
    const found = [
      ...(value.length > LONGEST
        ? [`Only the start is read, up to ${LONGEST.toLocaleString("en-IN")} characters.`]
        : []),
      ...(`${text}${sender.value}`.includes(HIDDEN)
        ? [`What looks like a password is hidden. The tools get a 0 for each ${HIDDEN}.`]
        : []),
      ...(showsTwoPayments(text)
        ? ["This looks like two payments. Each tool gives only one answer."]
        : []),
    ];
    // The end is gone by the next key, but the reader should still see why.
    if (value.length > LONGEST || text.length < LONGEST)
      notices.replaceChildren(...found.map((notice) => element("li", {}, notice)));
    view.follow(text);
  }

  function choose(sample: Sample | null) {
    box.value = sample?.text ?? "";
    sender.value = sample?.sender ?? "";
    clean();
    void read(true);
  }

  for (const sample of samples) {
    const button = element("button", { type: "button", "data-id": sample.id }, sample.name);
    button.addEventListener("click", () => choose(sample));
    buttons.append(button);
  }
  find("#own").addEventListener("click", () => {
    choose(null);
    box.focus();
  });

  box.addEventListener("input", (event) => {
    clean();
    void read((event as InputEvent).inputType === "insertFromPaste");
  });
  sender.addEventListener("input", () => {
    clean();
    void read(false);
  });
  // A browser may keep a page to show it again later. It shouldn't keep a message with it.
  addEventListener("pagehide", () => choose(null));
  addEventListener("pageshow", ({ persisted }) => {
    if (persisted) choose(samples[0] ?? null);
  });

  const isStarted = Promise.all(opened.map((tool) => tool.start()));
  notLocked.remove();
  find("#reader").hidden = false;
  box.value = samples[0]?.text ?? "";
  sender.value = samples[0]?.sender ?? "";
  clean();
  new ResizeObserver(() => say(Math.ceil(document.body.getBoundingClientRect().height))).observe(
    document.body,
  );
  await isStarted;
  await read(true);
  say("ready");
}

void main();

/** What runs in the locked frame: it takes a message and shows what each tool makes of it. */
import samples from "virtual:samples";
import tools from "virtual:tools";
import { element } from "./dom.ts";
import { missingLock, switchOff } from "./lock.ts";
import { openTool } from "./workers.ts";

const box = document.querySelector("textarea") as HTMLTextAreaElement;
const answers = document.querySelector("#answers") as HTMLElement;

const say = (word: "ready" | number) => parent.postMessage(word, "*");

/** Before a message can be typed and before any code of a tool runs. */
function lock(): string | null {
  const open = SWITCH_OFF ? switchOff() : [];
  if (open.length > 0) return `this browser keeps ${open.join(", ")}`;
  return SELF_CHECK ? missingLock() : null;
}

async function main() {
  const problem = lock();
  if (problem !== null) {
    answers.textContent = `Not locked: ${problem}`;
    return;
  }
  const opened = tools.map((tool) => openTool(tool));
  const problems = await Promise.all(opened.map((tool) => tool.start()));
  const read = async () => {
    const input = { sender: null, text: box.value };
    const readings = await Promise.all(opened.map((tool) => tool.read(input)));
    answers.replaceChildren(
      ...readings.map((reading) => element("p", {}, JSON.stringify(reading))),
    );
  };
  box.value = samples[0]?.text ?? "";
  box.addEventListener("input", () => void read());
  box.disabled = false;
  await read();
  if (problems.some((one) => one !== null)) answers.append(JSON.stringify(problems));
  say("ready");
  new ResizeObserver(() => say(Math.ceil(document.documentElement.scrollHeight))).observe(
    document.body,
  );
}

void main();

/** What runs in the locked frame: it takes a message and shows what each tool makes of it. */
import samples from "virtual:samples";
import tools from "virtual:tools";
import { missingLock, switchOff } from "./lock.ts";
import { openTool } from "./workers.ts";

const box = document.querySelector("textarea") as HTMLTextAreaElement;
const answers = document.querySelector("#answers") as HTMLElement;

const say = (word: "ready" | number) => parent.postMessage(word, "*");

async function main() {
  const problem = SELF_CHECK ? missingLock() : null;
  if (problem !== null) {
    answers.textContent = `Not locked: ${problem}`;
  } else {
    // Before any code of a tool runs.
    if (SWITCH_OFF) switchOff();
    const opened = tools.map((tool) => openTool(tool));
    const problems = await Promise.all(opened.map((tool) => tool.start()));
    const read = async () => {
      const input = { sender: null, text: box.value };
      const readings = await Promise.all(opened.map((tool) => tool.read(input)));
      answers.textContent = JSON.stringify(readings);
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
}

void main();

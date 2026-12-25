/** The tools say in the page what they say in Node, where the benchmark runs them. */
import { readFileSync } from "node:fs";
import { type Tool, toolInput } from "../../src/core/tool.ts";
import { FIELDS, type Message } from "../../src/core/types.ts";
import { tools } from "../../src/tools/registry.ts";
import { notesOn } from "../frame/notes.ts";
import { shown } from "../frame/words.ts";
import { knows as indianBankKnows } from "../tool/knows/indian-bank.ts";
import { knows as omoiKnows } from "../tool/knows/omoi.ts";
import { knows as smsledgerKnows } from "../tool/knows/smsledger.ts";
import { expect, test } from "./open.ts";

const messages = readFileSync(new URL("../../data/dev.jsonl", import.meta.url), "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);
/** The tools that refuse some senders, by what they themselves say about one. */
const KNOWS: Record<string, (sender: string) => boolean | Promise<boolean>> = {
  "indian-bank": indianBankKnows,
  omoi: omoiKnows,
  smsledger: smsledgerKnows,
};

/** What the page has to show for a tool: a value for each field, the notes beside them, and whether it refused. */
async function cardOf(tool: Tool, message: Message): Promise<string[]> {
  const input = toolInput(message);
  const isRefused = input.sender !== null && (await KNOWS[tool.id]?.(input.sender)) === false;
  if (isRefused) return ["refused"];
  const reading = await tool.read(input);
  const notes = notesOn(message.text, reading);
  return FIELDS.flatMap((field) => [
    reading.offered.includes(field) ? (shown(field, reading) ?? "nothing") : "",
    notes[field] ?? "",
  ]);
}

test("every public message is read in the page as it is in Node, by each tool", async ({
  open,
}) => {
  test.setTimeout(120_000);
  const demo = await open();
  const seen = await demo.document().evaluate(
    async (all) => {
      const get = (selector: string) => document.querySelector(selector) as HTMLInputElement;
      const [box, from, answers] = [get("#text"), get("#sender"), get(".answers")];
      const cards = [...document.querySelectorAll("[data-tool]")] as HTMLElement[];
      const readings: Record<string, (string | null)[]>[] = [];
      for (const { text, sender } of all) {
        from.value = sender;
        box.value = text;
        box.dispatchEvent(new Event("input"));
        while (answers.ariaBusy !== "false") await new Promise((resolve) => setTimeout(resolve, 1));
        readings.push(
          Object.fromEntries(
            cards.map((card) => [
              card.dataset.tool,
              card.classList.contains("refused")
                ? ["refused"]
                : [...card.querySelectorAll(".value, .note")].map(({ textContent }) => textContent),
            ]),
          ),
        );
      }
      return readings;
    },
    messages.map(({ text, sender }) => ({ text, sender })),
  );

  const wanted: Record<string, string[]>[] = [];
  for (const message of messages) {
    const cards: Record<string, string[]> = {};
    for (const tool of tools) cards[tool.id] = await cardOf(tool, message);
    wanted.push(cards);
  }
  expect(seen).toHaveLength(messages.length);
  for (const [at, cards] of wanted.entries()) expect(seen[at], messages[at]?.id).toEqual(cards);
});

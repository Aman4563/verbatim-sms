/** The tools say in the page what they say in Node, where the benchmark runs them. */
import { readFileSync } from "node:fs";
import { runChecks } from "../../src/core/checks.ts";
import { toolInput } from "../../src/core/tool.ts";
import { FIELDS, type Message, type Reading } from "../../src/core/types.ts";
import { tools } from "../../src/tools/registry.ts";
import { shown } from "../frame/words.ts";
import { expect, test } from "./open.ts";

const messages = readFileSync(new URL("../../data/dev.jsonl", import.meta.url), "utf8")
  .trimEnd()
  .split("\n")
  .map((line) => JSON.parse(line) as Message);

/** What the page has to show for a reading. */
function cardOf(text: string, reading: Reading): string[] {
  const values = FIELDS.map((field) =>
    reading.offered.includes(field) ? (shown(field, reading) ?? "nothing") : "",
  );
  const results = runChecks(text, reading);
  const reasons = results.flatMap(({ reason }) => (reason === undefined ? [] : [reason]));
  const [first = "", ...others] = reasons;
  if (first !== "")
    return [...values, [first[0]?.toUpperCase() + first.slice(1), ...others].join(", and ")];
  const isChecked = results.some(({ result }) => result === "passed");
  return [...values, isChecked ? "Nothing odd" : "Nothing to check"];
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
              [...card.querySelectorAll(".value")].map(({ textContent }) => textContent),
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
    for (const tool of tools)
      cards[tool.id] = cardOf(message.text, await tool.read(toolInput(message)));
    wanted.push(cards);
  }
  expect(seen).toHaveLength(messages.length);
  for (const [at, cards] of wanted.entries()) expect(seen[at], messages[at]?.id).toEqual(cards);
});

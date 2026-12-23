/**
 * What may be published about a tool's run on other people's messages: the row's ID and whether each field
 * was right. No text, no value that a tool gave, and no hash of our own. The IDs are the publishers'. Those of
 * the scam messages are the start of a hash of the text, which leads to a text only for somebody who has it.
 */
import { type FieldResult, scoreMessage } from "../core/score.ts";
import { FIELDS, type Field, type Message, type Reading } from "../core/types.ts";
import { SETS, type SetName } from "./load.ts";

export interface Outcome {
  id: string;
  tool: string;
  withSender: boolean;
  /** The tool crashed or gave no answer in time. */
  failed: boolean;
  right: boolean;
  /** Only the fields that the set can be scored on. */
  fields: Partial<Record<Field, FieldResult>>;
}

export function outcomeOf(
  message: Message,
  run: { tool: string; withSender: boolean; reading: Reading },
): Outcome {
  if (!Object.hasOwn(SETS, message.split)) throw new Error(`${message.id} is in no outside set`);
  const { fields } = SETS[message.split as SetName];
  const score = scoreMessage(message.gold, run.reading);
  return {
    id: message.id,
    tool: run.tool,
    withSender: run.withSender,
    failed: run.reading.failed !== undefined,
    right: score.coreExact,
    fields: Object.fromEntries(fields.map((field) => [field, score.fields[field]])),
  };
}

const RESULTS: readonly unknown[] = [
  "right",
  "wrong",
  "missing",
  "invented",
  "not-offered",
] satisfies FieldResult[];
const isName = (value: unknown) => typeof value === "string" && /^[\w-]{1,60}$/.test(value);

/** One line per outcome. Anything that isn't part of an outcome is dropped, or refused where one is expected. */
export function outcomesFile(outcomes: Outcome[]): string {
  return outcomes
    .map(({ id, tool, withSender, failed, right, fields }) => {
      const named = Object.entries(fields);
      const allowed =
        [id, tool].every(isName) &&
        [withSender, failed, right].every((value) => typeof value === "boolean") &&
        named.every(
          ([field, result]) => FIELDS.includes(field as Field) && RESULTS.includes(result),
        );
      if (!allowed) throw new Error("an outcome may hold only IDs and results");
      return `${JSON.stringify({ id, tool, withSender, failed, right, fields })}\n`;
    })
    .join("");
}

/** How many messages that are no payment were read as a completed one. The only figure for scam messages. */
export function readAsPayment(outcomes: Outcome[]): { messages: number; asPayment: number } {
  const asPayment = outcomes.filter(({ fields }) => fields.direction === "invented").length;
  return { messages: outcomes.length, asPayment };
}

/** What a tool is given, and what it must be. */
import type { Message, Reading } from "./types.ts";

declare const madeByToolInput: unique symbol;

/**
 * All that a tool may know of a message. The ID, kind, bank and language would give the answer away, so
 * the type refuses a whole message, and anything that `toolInput` didn't make.
 */
export interface ToolInput {
  /** Null in the runs without a sender. */
  readonly sender: string | null;
  readonly text: string;
  /** Exists only in the types. */
  readonly [madeByToolInput]: true;
}

/** An adapter around somebody's tool. */
export type Tool = (input: ToolInput) => Reading | Promise<Reading>;

/** What a tool made of a message. Every report shows both, because a sender can hint at the answer. */
export interface BothReadings {
  withSender: Reading;
  withoutSender: Reading;
}

export function toolInput(message: Message, { withSender = true } = {}): ToolInput {
  const { sender, text } = message;
  return Object.freeze({ sender: withSender ? sender : null, text }) as ToolInput;
}

/** The only way that a runner should call a tool, so that neither reading is left out. */
export async function readBothWays(tool: Tool, message: Message): Promise<BothReadings> {
  return {
    withSender: await tool(toolInput(message)),
    withoutSender: await tool(toolInput(message, { withSender: false })),
  };
}

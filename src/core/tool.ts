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

export function toolInput(message: Message, { withSender = true } = {}): ToolInput {
  const { sender, text } = message;
  return Object.freeze({ sender: withSender ? sender : null, text }) as ToolInput;
}
